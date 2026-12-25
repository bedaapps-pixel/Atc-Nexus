/** “If material changed hands” (T065; C35, A43), on what the server really answers (made/moves.ts), and in its panel. */
import { HadiProvider } from "hadi-ui";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, MemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { to } from "../addresses";
import { forget } from "../api/call";
import type { LetGo, Move } from "../api/hands";
import { App } from "../App";
import { handsAnswers } from "../made/moves";
import { pretend } from "../made/server";
import { HANDS } from "../words/hands";
import { STATE } from "../words/orders";
import { OrderHands } from "./OrderHands";

const LET = handsAnswers.letGo as Record<string, LetGo>;
const FROM = handsAnswers.from as Record<string, Move>;
const asked: string[] = [];
beforeEach(() => {
  vi.unstubAllGlobals();
  vi.stubEnv("VITE_ON", "all");
  forget();
  localStorage.clear();
  asked.length = 0;
});

describe("on the answers of the server", () => {
  const followed: string[] = [];
  /** `refuse`: what the server says to a quantity. */
  const show = (ref: string, answer?: (url: URL) => Response | undefined) => {
    followed.length = 0;
    vi.stubGlobal("fetch", async (at: string) => {
      asked.push(at);
      const url = new URL(at, "http://here");
      return answer?.(url) ?? Response.json(url.pathname.endsWith("let-go") ? LET[ref] : FROM[ref]);
    });
    render(
      <MemoryRouter>
        <HadiProvider locale="en-GB">
          <OrderHands n={LET[ref]!.order.n} revision={1} months={6} open onOpen={() => undefined} onFollow={(r) => followed.push(r)} onStop={() => undefined} />
        </HadiProvider>
      </MemoryRouter>,
    );
  };
  const table = (name: RegExp | string) => screen.findByRole("table", { name });
  /** The two sides of an order: now, and after it. */
  const sides = (of: HTMLElement, ref: string) => {
    const body = [...of.querySelectorAll("tbody")].find((b) => b.querySelector("th")!.textContent.includes(ref))!;
    return [...body.querySelectorAll("td")].map((c) => c.textContent);
  };

  it("I06: says first what is not known of it, so that nothing is taken for none, and is silent where all is known", async () => {
    show("P/MO/3");
    const said = await screen.findByText(/Not known until it is put right in the files/);
    expect(said.textContent).toBe(`${HANDS.unsure} Not in the stock file: NONE.`);
    expect(said.compareDocumentPosition(screen.getByRole("heading", { name: HANDS.lets }))).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    cleanup();
    show("P/MO/1");
    await screen.findByRole("heading", { name: HANDS.lets });
    expect(screen.queryByText(/Not known until/)).toBeNull();
  });

  it("C35: names what it has, the orders that could start with it, and what becomes of it", async () => {
    show("P/MO/1");
    const starts = await table("1 other order could then start:");
    const [now, after] = sides(starts, "P/MO/2");
    expect(now).toContain(STATE.short.label);
    expect(now).toContain("Buy: 5 KG of RM-01");
    expect(after).toBe(STATE.ready.label);
    expect(screen.getByRole("link", { name: "RM-01" }).getAttribute("href")).toBe(to.material({ code: "RM-01", uom: "KG" }, 6));
    const [, self] = sides(await table(HANDS.self), "P/MO/1");
    expect(self).toContain("Buy: 5 KG of RM-01");
    // The one that could start opens; the order itself is the one that is open.
    await userEvent.click(within(starts).getByRole("button", { name: "TEST-01 P/MO/2" }));
    expect(followed).toEqual(["P/MO/2"]);
    expect(within(await table(HANDS.self)).queryByRole("button")).toBeNull();
    // Nobody has what it lacks itself.
    expect(screen.getAllByText(HANDS.giversNone)).toHaveLength(2);
  });

  it("A43: shows both orders and every other one that changes, by its state of page 12, with as much as can change hands", async () => {
    show("P/MO/2");
    const both = await table("10 KG of RM-01 from P/MO/1 to P/MO/2");
    const heads = [...both.querySelectorAll("tbody th")].map((h) => h.textContent);
    expect(heads[0]).toMatch(/^TEST-01 P\/MO\/2 receives, starts 9 Dec 2026$/);
    expect(heads[1]).toMatch(/^P\/MO\/1 No SEC item gives, starts 5 Dec 2026$/);
    expect(heads).toHaveLength(2 + FROM["P/MO/2"]!.others.length);
    expect(sides(both, "P/MO/2")[1]).toBe(STATE.ready.label);
    expect(asked.at(-1)).toContain("qty=10");
    expect(document.body.textContent).not.toMatch(/\bsteps?\b|undefined|null|NaN/i);
  });

  it("p18: names every order by its SEC item, with its number small under it, and one without says so", async () => {
    show("P/MO/2");
    const both = await table("10 KG of RM-01 from P/MO/1 to P/MO/2");
    const names = (of: Element) => [...of.querySelectorAll(".nx-mo")].map((n) => [n.querySelector("strong")!.textContent, n.querySelector("small")!.textContent]);
    expect(names(both).slice(0, 2)).toEqual([["TEST-01", "P/MO/2"], ["P/MO/1", "No SEC item"]]);
    // The one that could give, above what is compared with it.
    expect(names(both.closest(".nx-giver")!)[0]).toEqual(["P/MO/1", "No SEC item"]);
  });

  it("asks again with the quantity that is typed, and only on a press", async () => {
    show("P/MO/2");
    await table(/^10 KG/);
    const box = screen.getByRole("textbox", { name: HANDS.qty });
    const before = asked.length;
    await userEvent.clear(box);
    await userEvent.type(box, "4");
    expect(asked).toHaveLength(before);
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(asked.at(-1)).toContain("qty=4&"));
  });

  it("says why a quantity cannot change hands, at the quantity, and shows no answer to another one", async () => {
    show("P/MO/2", (url) => (url.searchParams.get("qty") === "11" ? Response.json(handsAnswers.refused, { status: 400 }) : undefined));
    await table(/^10 KG/);
    const box = screen.getByRole("textbox", { name: HANDS.qty });
    await userEvent.clear(box);
    await userEvent.type(box, "11{Enter}");
    await waitFor(() => expect(box.getAttribute("aria-invalid")).toBe("true"));
    expect(document.getElementById(box.getAttribute("aria-describedby")!.split(" ")[0]!)!.textContent).toBe(handsAnswers.refused.message);
    expect(screen.queryByRole("table", { name: /^10 KG/ })).toBeNull();
  });

  it("a server that fails says so, and can be asked again", async () => {
    let fails = true;
    show("P/MO/1", () => (fails ? Response.json({ code: "fault", message: "Nexus could not do that." }, { status: 500 }) : undefined));
    expect(await screen.findByText("Nexus could not do that.")).toBeTruthy();
    fails = false;
    await userEvent.click(screen.getByRole("button", { name: /again/i }));
    expect(await table("1 other order could then start:")).toBeTruthy();
  });

  it.each(Object.keys(LET))("%s: every part has its words", async (ref) => {
    show(ref);
    expect(await screen.findByRole("heading", { name: HANDS.takes })).toBeTruthy();
    await waitFor(() => expect(document.querySelector("[aria-busy=true]")).toBeNull());
    expect(document.body.textContent).not.toMatch(/\bsteps?\b|undefined|null|NaN|Invalid/i);
    if (!LET[ref]!.holds.length) expect(screen.getByText(HANDS.hasNone)).toBeTruthy();
    if (!LET[ref]!.takes.length) expect(screen.getByText(LET[ref]!.order.start ? HANDS.takesNone : HANDS.noStart)).toBeTruthy();
  });
});

describe("in the panel of an order", () => {
  const open = (at: string) => {
    const answer = pretend();
    vi.stubGlobal("fetch", (url: string, init?: RequestInit) => (asked.push(`${init?.method ?? "GET"} ${url}`), answer(url, init)));
    const router = createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: [at] });
    render(<RouterProvider router={router} />);
    return router;
  };
  /** One that has something from stock and waits for something else. */
  const some = async () => {
    const said = (await (await pretend()("/api/orders?revision=7&months=6")).json()) as { rows: { ref: string; n: number; status: string }[] };
    for (const r of said.rows.filter((x) => x.status === "short")) {
      const a = (await (await pretend()(`/api/orders/${r.n}/let-go?revision=7`)).json()) as LetGo;
      if (a.takes.some((t) => t.givers.length)) return { ref: r.ref, giver: a.takes.find((t) => t.givers.length)!.givers[0]!.ref };
    }
    throw new Error("The made-up plant has none.");
  };

  it("is asked for when it is opened and not before, says “Advice only” either way, and changes nothing", async () => {
    const { ref } = await some();
    const router = open(to.order(ref));
    const button = await screen.findByRole("button", { name: HANDS.open });
    expect(screen.getByText(/^Advice only\./)).toBeTruthy();
    expect(asked.some((a) => a.includes("let-go"))).toBe(false);
    await userEvent.click(button);
    expect(await screen.findByRole("heading", { name: HANDS.takes })).toBeTruthy();
    expect(screen.getByText(/^Advice only\./)).toBeTruthy();
    expect(router.state.location.search).toContain("part=hands");
    expect(asked.every((a) => a.startsWith("GET "))).toBe(true);
    await userEvent.click(screen.getByRole("button", { name: HANDS.close }));
    expect(screen.queryByRole("heading", { name: HANDS.takes })).toBeNull();
  });

  it("leads to the other order, and back to the part that was open", async () => {
    const { ref, giver } = await some();
    const router = open(`${to.order(ref)}&part=hands`);
    await userEvent.click((await screen.findAllByRole("button", { name: new RegExp(`${giver}( No SEC item)?$`) }))[0]!);
    await waitFor(() => expect(new URLSearchParams(router.state.location.search).get("open")).toBe(giver));
    await router.navigate(-1);
    expect(await screen.findByRole("heading", { name: HANDS.takes })).toBeTruthy();
    expect(new URLSearchParams(router.state.location.search).get("open")).toBe(ref);
  });

  it("is not there while it is not released", async () => {
    vi.stubEnv("VITE_ON", "orders");
    const { ref } = await some();
    open(`${to.order(ref)}&part=hands`);
    await screen.findByRole("heading", { name: "More about it" });
    expect(screen.queryByText(HANDS.title)).toBeNull();
    expect(asked.some((a) => a.includes("let-go"))).toBe(false);
  });
});
