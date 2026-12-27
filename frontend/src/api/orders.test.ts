/** The list of the orders comes short over the line, and is read whole. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { forget } from "./call";
import { orderRow, orders, type Orders, wholeOrders } from "./orders";

const steel = { key: "STEEL|kg", kind: "short", cause: "late", material: "STEEL", name: "Steel", supplier: "Test Vendor", uom: "kg", due: "2026-11-06", days: 25 };
const copper = { ...steel, key: "COPPER|kg", material: "COPPER", name: "Copper", supplier: null, due: null, days: null };
const short = { revision: 7, things: [steel, copper], rows: [{ ref: "A", held: [0, 5, 1, null] }, { ref: "B", held: [] }, { ref: "C", held: [0, 0] }] };
const whole = {
  revision: 7,
  rows: [
    { ref: "A", held: [{ ...steel, qty: 5 }, { ...copper, qty: null }] },
    { ref: "B", held: [] },
    { ref: "C", held: [{ ...steel, qty: 0 }] },
  ],
};
afterEach(() => { vi.unstubAllGlobals(); forget(); });

describe("the list of the orders", () => {
  it("gives each order its own quantity, also none and zero", () => expect(wholeOrders(short as never)).toEqual(whole));
  it("stays as it is from a server that sends it whole", () => expect(wholeOrders(whole as never)).toBe(whole));
  it("is asked for short, made whole once, and one order is taken from it without asking again", async () => {
    const asked: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => { asked.push(url); return Response.json(short); });
    const first = (await orders(7, 6)) as Orders;
    expect(first).toEqual(whole);
    expect(await orders(7, 6)).toBe(first);
    expect(await orderRow("A", 7, 6)).toBe(first.rows[0]);
    expect(asked).toEqual([expect.stringContaining("packed=1")]);
  });
});
