/** What Ctrl and K finds (T066), on what the server really finds (made/found.ts), and how a search compares. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { to } from "./addresses";
import { forget } from "./api/call";
import type { Found } from "./api/find";
import { foundAnswers } from "./made/found";
import { finder, search, typed, wordsOf, type Hit } from "./search";
import { FIND } from "./words/find";

const none = foundAnswers["nothing at all"] as Found;
const asked: string[] = [];
const material = (n: number, code: string, name = "Copper wire", uom = "KG") => ({ n, code, name, uom, conditions: ["enough"] });
type Answer = [status: number, body: object];
/** The materials of the page, and what the server finds beside them. */
const serve = (rows: object[], found: Answer, materials: Answer = [200, { revision: 1, months: [], rows }]) =>
  vi.stubGlobal("fetch", async (url: string) => {
    asked.push(url);
    const [status, body] = url.startsWith("/api/find") ? found : materials;
    return Response.json(body, { status });
  });
const of = (hits: Hit[], group: string) => hits.filter((h) => h.group === group || h.group.startsWith(`${group},`));
const one = (hits: Hit[], label: string) => hits.find((h) => h.label.startsWith(label))!;

beforeEach(() => {
  vi.unstubAllGlobals();
  vi.stubEnv("VITE_ON", "all");
  forget();
  asked.length = 0;
});

describe("how a search compares", () => {
  it("wants every word, in any order, in small or large letters", () => {
    const m = { code: "CU-01", name: "Bushing, 36 kV", category: "Raw Material / Copper" };
    for (const text of ["bushing 36", "KV cu", "material/copper 36", "", "  "]) expect(finder(text)(m), text).toBe(true);
    expect(finder("bushing 24")(m)).toBe(false);
    expect(wordsOf("creme")("Crème")).toBe(true);
  });
  it("the lengthening mark of Arabic hinders nothing and is no letter, as on the server", async () => {
    for (const text of ["محـــول", "محول ــ نحاس", "ـمحول", "نحاس ـ محول"]) expect([wordsOf(text)("محول نحاس"), wordsOf("محول")(text)], text).toEqual([true, true]);
    expect([typed(" محـــول ــ  نحاسـ"), typed("ــ")]).toEqual(["محول نحاس", ""]);
    serve([material(1, "RM-01", "محول ــ نحاس"), material(2, "محول نحاس")], [200, none]);
    for (const q of ["ــ", "مـ"]) expect(await search(q, 1, 6)).toEqual([]);
    expect(asked).toEqual([]);
    expect((await search("محــول ـ نحاس", 1, 6)).map((h) => h.id)).toEqual(["m2", "m1"]);
  });
});

describe("while the switch is off", () => {
  it("finds the materials alone, and asks for nothing else", async () => {
    vi.stubEnv("VITE_ON", "");
    serve([material(1, "CU-01"), material(2, "AL-01", "Tape")], [500, {}]);
    expect(await search("cu", 1, 6)).toEqual([{ id: "m1", label: "CU-01  Copper wire", group: "Materials", href: to.material(material(1, "CU-01")) }]);
    expect(asked).toHaveLength(1);
  });
});

describe("everything there is", () => {
  const twelve = () => serve([material(1, "RM-01", "Wire 12 mm"), material(2, "12")], [200, foundAnswers["12"]]);

  it("each kind stands under its own name, the one with what was typed whole before the others", async () => {
    twelve();
    const groups = [...new Set((await search(" 12 ", 1, 6)).map((h) => h.group))];
    expect(groups).toEqual([FIND.materials, FIND.orders, FIND.idle, FIND.suppliers, FIND.purchaseOrders, FIND.salesLines]);
    expect(of(await search("12", 1, 6), FIND.materials).map((h) => h.label)).toEqual(["12  Copper wire", "RM-01  Wire 12 mm"]);
    // Without one that was typed whole: orders, materials, and then the others.
    serve([material(1, "X-12")], [200, foundAnswers["12"]]);
    forget();
    expect([...new Set((await search("12", 1, 6)).map((h) => h.group))].slice(0, 3)).toEqual([FIND.orders, FIND.materials, FIND.idle]);
    // An order that is typed whole stands first of all.
    serve([], [200, foundAnswers["p/mo/12"]]);
    expect((await search("p/mo/12", 1, 6))[0]!.label).toMatch(/^TEST-01 {2}P\/MO\/12, /);
  });
  it("p18: an order stands there by its SEC item with its number after it, and one without says so", async () => {
    const orders = foundAnswers["12"].orders;
    const [first, second] = orders.rows;
    serve([], [200, { ...foundAnswers["12"], orders: { ...orders, rows: [first, { ...second, sec: "" }] } }]);
    const said = of(await search("12", 1, 6), FIND.orders).map((h) => h.label.replace(/, [^,]+$/, ""));
    expect(said).toEqual([`${first!.sec}  ${first!.ref}`, `${second!.ref}  No SEC item`]);
    expect(first!.sec).toBeTruthy();
  });

  it("every one leads to where it is seen, in the period the person is on or a longer one that holds it", async () => {
    twelve();
    const hits = await search("12", 1, 6);
    expect(one(hits, "TEST-01  P/MO/12, ").href).toBe(to.order("P/MO/12"));
    expect(one(hits, "S-12 ").href).toBe(to.orders({ q: "S-12" }));
    // Of the period of the page nothing is said while it is long enough.
    expect(one(await search("12", 1, 6, 3), "S-112").href).toBe(to.orders({ q: "S-112", months: 6 }));
    expect(one(await search("12", 1, 6, 9), "S-112").href).toBe(to.orders({ q: "S-112", months: 9 }));
    // Its orders start after twelve months: no list shows them, and it says so.
    expect(one(hits, "S-120")).toMatchObject({ label: "S-120  1 order after twelve months", href: undefined });
  });

  it("a supplier and a purchase order lead to whom to ask, or to what they bring", async () => {
    twelve();
    const hits = await search("12", 1, 6);
    const at = (label: string) => one(hits, label).href;
    expect([at("Dune Wire 12"), at("PO-12 ")]).toEqual([to.supplier("supplier:Dune Wire 12"), to.supplier("supplier:Dune Wire 12")]);
    expect(at("Dune Rope 12")).toBe(to.material({ code: "WIRE-12", uom: "KG" }));
    expect(at("Dune Idle 12")).toBe(to.idle({ code: "IDLE-12", uom: "KG" }));
    expect(one(hits, "Dune Idle 12").label).toContain("brings IDLE-12");
    expect(one(hits, "Dune Else 12")).toMatchObject({ href: undefined, label: expect.stringContaining("no order needs what it brings") });
  });

  it("p17: what nobody asks for says its stock, its hold, and that no open order asks for it", async () => {
    twelve();
    const [hit] = of(await search("12", 1, 6), FIND.idle);
    expect(hit).toMatchObject({ label: "ELSE-12  Test wire, 0 KG in stock, 0 on hold, no open order asks for it" });
    expect(one(await search("12", 1, 6), "IDLE-12")).toMatchObject({ label: "IDLE-12  Test wire, 3 KG in stock, 1 on hold, no open order asks for it", href: to.idle({ code: "IDLE-12", uom: "KG" }) });
  });

  it("R042: an excluded material says so, whether orders ask for it or not", async () => {
    const idle = { total: 1, rows: [{ code: "FB-9", uom: "PC", name: "Bolt", onHand: 3, held: 0, excluded: true }] };
    serve([{ ...material(1, "FB-1700", "Bolt", "PC"), conditions: ["excluded"] }], [200, { ...none, idle }]);
    const hits = await search("fb", 1, 6);
    expect(of(hits, FIND.materials).map((h) => h.label)).toEqual(["FB-1700  Bolt, excluded"]);
    expect(of(hits, FIND.idle).map((h) => h.label)).toEqual(["FB-9  Bolt, 3 PC in stock, 0 on hold, no open order asks for it, excluded"]);
  });

  it("of each kind there are eight, and it says of how many", async () => {
    serve(Array.from({ length: 30 }, (_, i) => material(i, `CU-${i}`)), [200, none]);
    const hits = await search("cu", 1, 6);
    expect([hits.length, hits[0]!.group]).toEqual([8, "Materials, 8 of 30"]);
  });

  it("one code in two units is two materials", async () => {
    serve([material(1, "CU"), material(2, "CU", "Copper wire", "M")], [200, none]);
    expect((await search("cu", 1, 6)).map((h) => h.label)).toEqual(["CU  Copper wire, in KG", "CU  Copper wire, in M"]);
  });

  it("nothing found says what can be searched for", async () => {
    serve([], [200, none]);
    const hits = await search("nothing at all", 1, 6);
    expect(hits).toHaveLength(1);
    for (const word of ["“nothing at all”", "order", "SEC item", "sales line", "purchase order", "supplier", "material"]) expect(hits[0]!.label).toContain(word);
    expect(hits[0]!.href).toBeUndefined();
  });

  it("one letter alone asks for nothing", async () => {
    serve([], [200, none]);
    expect(await search(" m ", 1, 6)).toEqual([]);
    expect(asked).toEqual([]);
  });

  it("what could not be searched is said, and the rest is there", async () => {
    serve([material(1, "CU")], [500, { code: "fault", message: "Try again." }]);
    expect((await search("cu", 1, 6)).map((h) => h.label)).toEqual(["CU  Copper wire", FIND.failed("Try again.")]);
    forget();
    serve([], [200, foundAnswers["12"]], [500, { code: "fault", message: "Try again." }]);
    const labels = (await search("12", 1, 6)).map((h) => h.label);
    expect(labels.at(-1)).toBe(FIND.materialsFailed("Try again."));
    expect(labels.length).toBeGreaterThan(10);
  });

  it("does not lead to a page that is not released", async () => {
    vi.stubEnv("VITE_ON", "find");
    twelve();
    const hits = await search("12", 1, 6);
    expect(one(hits, "TEST-01  P/MO/12, ").href).toBeUndefined();
    expect(one(hits, "IDLE-12").href).toBeDefined();
  });
});
