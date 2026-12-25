/** What is chosen and typed on a page while it is not drawn yet, as with a list of thousands of rows. */
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect, useRef, useState } from "react";
import { createMemoryRouter, Outlet, Router, RouterProvider, type Location, type To } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { HadiProvider, Fold } from "hadi-ui";
import { App } from "./App";
import { forget } from "./api/call";
import { forgetPlaces, useBack, useOpened, useSpot, useView } from "./hooks";
import { pretend } from "./made/server";
import { choicesOf, choose } from "./test-choose";

/** What the page has in its hands, also when it was drawn long ago. */
const hands: { view?: ReturnType<typeof useView> } = {};
const view = { set: (c: Parameters<ReturnType<typeof useView>["set"]>[0]) => hands.view!.set(c), show: (key: string) => hands.view!.show(key), close: () => hands.view!.close() };
function Page() {
  const now = useView();
  useEffect(() => void (hands.view = now));
  return <input aria-label="Search" value={now.typed} onChange={(e) => now.type(e.target.value)} />;
}
const open = (...at: string[]) => {
  const router = createMemoryRouter([{ path: "/orders", element: <Page /> }, { path: "*", element: <App /> }], { initialEntries: at });
  render(<RouterProvider router={router} />);
  return { router, address: () => router.state.location.search };
};
const box = () => screen.getByLabelText<HTMLInputElement>("Search");
const letters = (text: string) => fireEvent.change(box(), { target: { value: text } });

beforeEach(() => {
  vi.unstubAllEnvs();
  forget();
  localStorage.clear();
  vi.stubGlobal("fetch", pretend("one"));
});

describe("what is chosen on a page", () => {
  it("holds both of two changes that come before the page is drawn again", () => {
    const { address } = open("/orders?start=old");
    act(() => {
      view.set({ q: "coil" });
      view.set({ group: "Coils", start: null });
    });
    expect(address()).toBe("?q=coil&group=Coils");
  });
  it("holds a change that a part of the page makes that was drawn long ago", () => {
    const { address } = open("/orders");
    const before = hands.view!;
    act(() => view.set({ group: "Coils" }));
    act(() => before.show("P/MO/1"));
    expect(address()).toBe("?group=Coils&open=P%2FMO%2F1");
  });
  it("closes a panel once, however often it is asked to", async () => {
    const { router, address } = open("/data", "/orders?q=coil");
    act(() => view.show("P/MO/1"));
    act(() => {
      view.close();
      view.close();
    });
    await waitFor(() => expect(address()).toBe("?q=coil"));
    expect(router.state.location.pathname).toBe("/orders");
  });
});

describe("what is typed in the search of a page", () => {
  it("is in the address before a row that is opened at once, which stays open, and Back finds it", async () => {
    const { router, address } = open("/orders");
    letters("coil");
    act(() => view.show("P/MO/1"));
    expect(address()).toBe("?q=coil&open=P%2FMO%2F1");
    await act(() => new Promise((r) => setTimeout(r, 300))); // the letters would come now
    expect(address()).toBe("?q=coil&open=P%2FMO%2F1");
    act(() => view.close());
    await waitFor(() => expect(address()).toBe("?q=coil"));
    expect(box().value).toBe("coil");
    expect(router.state.historyAction).toBe("POP");
  });
  it("is not lost to a filter that is chosen at once", () => {
    const { address } = open("/orders");
    letters("coil");
    act(() => view.set({ group: "Coils" }));
    expect(address()).toBe("?q=coil&group=Coils");
  });
  it("goes with one press, also before it was in the address", async () => {
    const { address } = open("/orders?group=Coils");
    letters("coil");
    act(() => view.set({ q: null, group: null }));
    expect(box().value).toBe("");
    await act(() => new Promise((r) => setTimeout(r, 300)));
    expect(address()).toBe("");
  });
  it("follows an address that Back or a link changed, and keeps the letters that came after those that were sent", async () => {
    const { router, address } = open("/orders?q=oil");
    await act(() => router.navigate("/orders?q=coil"));
    expect(box().value).toBe("coil");
    await act(() => router.navigate(-1));
    expect(box().value).toBe("oil");
    letters("oil b");
    await waitFor(() => expect(address()).toBe("?q=oil+b"));
    letters("oil ba");
    expect(box().value).toBe("oil ba");
    await waitFor(() => expect(address()).toBe("?q=oil+ba"));
  });
});

it("the box keeps its letters while the page of the new address is still drawn", async () => {
  /** What is on its way: a long list makes the address of a page wait like this. */
  const coming: (() => void)[] = [];
  function Slow() {
    const [location, setLocation] = useState<Partial<Location>>({ pathname: "/orders", search: "" });
    const replace = (to: To, state: unknown) => void coming.push(() => setLocation({ ...(to as Partial<Location>), state, key: `${coming.length}` }));
    return <Router location={location} navigator={{ createHref: String, go: vi.fn(), push: replace, replace }}><Page /></Router>;
  }
  render(<Slow />);
  letters("coil");
  await waitFor(() => expect(coming).toHaveLength(1));
  expect(box().value).toBe("coil");
  letters("coil 1");
  act(() => coming[0]!());
  expect(box().value).toBe("coil 1");
  await waitFor(() => expect(coming).toHaveLength(2));
  act(() => coming[1]!());
  expect(hands.view!.get("q")).toBe("coil 1");
});

it("a figure that is pressed on Material Explorer keeps what was typed and chosen", async () => {
  vi.stubGlobal("fetch", pretend());
  const { address } = open("/materials?view=all");
  await screen.findByRole("table");
  const pick = screen.getByRole<HTMLButtonElement>("combobox", { name: "Category" });
  await choose(pick, (await choicesOf(pick))[1]!);
  const category = new URLSearchParams(address()).get("category");
  expect(category).toBeTruthy();
  const code = screen.getAllByRole("row").at(-1)!.querySelector("button strong")!.textContent!;
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: code } });
  await userEvent.click(screen.getByRole("button", { name: code }));
  await act(() => new Promise((r) => setTimeout(r, 300)));
  const now = new URLSearchParams(address());
  expect([now.get("category"), now.get("q"), now.get("open")?.split("|")[0]]).toEqual([category, code, code]);
  expect(screen.getByRole("complementary")).toBeTruthy();
});

describe("Back to a long table", () => {
  const HIGH = 100, SIGHT = 500;
  type Spot = Parameters<typeof useSpot>[1];
  /** Only ten of its rows are drawn, from `first` on. */
  function Long({ first, spot }: { first: number; spot: Spot }) {
    const box = useRef<HTMLDivElement>(null);
    useSpot(box, spot);
    return <div ref={box}><div data-testid="room" style={{ overflowY: "auto" }}><table><tbody>
      <tr aria-hidden><td /></tr>
      {Array.from({ length: 10 }, (_, i) => <tr key={first + i} aria-rowindex={first + i}><td>{first + i}</td></tr>)}
    </tbody></table></div></div>;
  }
  it("finds the row by its number when the rows at the top are drawn first", async () => {
    const room = () => screen.getByTestId("room");
    vi.spyOn(Element.prototype, "clientHeight", "get").mockImplementation(function (this: Element) { return this.tagName === "TR" ? HIGH : SIGHT; });
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      return new DOMRect(0, this.tagName === "TR" ? Number(this.getAttribute("aria-rowindex")) * HIGH - room().scrollTop : 0, 300, HIGH);
    });
    let now: ReturnType<Spot["get"]> = { top: 0, line: -1, over: 0, left: 0 };
    const spot: Spot = { get: () => now, put: (at, left) => void (now = { ...at, left }) };
    const { unmount } = render(<Long first={117} spot={spot} />);
    room().scrollTop = 12_125;
    fireEvent.scroll(room());
    await waitFor(() => expect(now).toEqual({ top: 12_125, line: 121, over: 25, left: 0 }));
    unmount();
    const { rerender } = render(<Long first={0} spot={spot} />);
    expect(room().scrollTop).toBe(12_125);
    rerender(<Long first={117} spot={spot} />);
    await new Promise((done) => setTimeout(done, 200));
    expect(room().scrollTop).toBe(12_125);
    vi.restoreAllMocks();
  });
});

describe("Back to a panel", () => {
  const Around = () => {
    useBack();
    return <Outlet />;
  };
  /** Its lines come a moment after it. */
  function Panel() {
    const [there, setThere] = useState(false);
    const [open, setOpen] = useOpened("all of it");
    useEffect(() => {
      const timer = setTimeout(() => setThere(true), 20);
      return () => clearTimeout(timer);
    }, []);
    return <div className="hd-panel-body" data-testid="panel">{there && <button aria-expanded={open} onClick={() => setOpen(!open)}>All of it</button>}</div>;
  }
  const panel = () => screen.getByTestId("panel");
  it("finds it as it was left, and a new step begins at its top", async () => {
    forgetPlaces();
    const router = createMemoryRouter([{ element: <Around />, children: [{ path: "/orders", element: <Panel /> }, { path: "/data", element: "Data" }] }], { initialEntries: ["/orders?open=1"] });
    render(<RouterProvider router={router} />);
    fireEvent.click(await screen.findByRole("button", { expanded: false }));
    panel().scrollTop = 300;
    fireEvent.scroll(panel());
    await act(() => router.navigate("?open=1&group=Coils", { replace: true })); // a choice on the page
    fireEvent.pointerDown(document.body);
    await act(() => router.navigate("/data"));
    expect(screen.queryByTestId("panel")).toBeNull();
    await act(() => router.navigate(-1));
    expect(await screen.findByRole("button", { expanded: true })).toBeTruthy();
    await waitFor(() => expect(panel().scrollTop).toBe(300));
    await act(() => router.navigate("/data"));
    await act(() => router.navigate("/orders?open=1"));
    expect(await screen.findByRole("button", { expanded: false })).toBeTruthy();
    expect(panel().scrollTop).toBe(0);
  });
  it("unfolds what was unfolded, and puts the focus on what was pressed in it", async () => {
    forgetPlaces();
    const Folds = () => <div className="hd-panel-body">{["one", "two"].map((n) => <Fold key={n} title="The others"><button data-testid={n}>Open it</button></Fold>)}</div>;
    const router = createMemoryRouter([{ element: <Around />, children: [{ path: "/orders", element: <Folds /> }, { path: "/data", element: "Data" }] }], { initialEntries: ["/orders"] });
    render(<HadiProvider locale="en-GB"><RouterProvider router={router} /></HadiProvider>);
    const all = () => [...document.querySelectorAll("details")];
    all()[1]!.open = true;
    fireEvent.click(screen.getByTestId("two"));
    await act(() => router.navigate("/data"));
    await act(() => router.navigate(-1));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByTestId("two")));
    expect(all().map((d) => d.open)).toEqual([false, true]);
    await act(() => router.navigate("/data"));
    await act(() => router.navigate("/orders"));
    expect(all().map((d) => d.open)).toEqual([false, false]);
  });
  it("a fold that was opened by keyboard is open again after Back, also when nothing else was pressed before leaving", async () => {
    forgetPlaces();
    const Folds = () => <div className="hd-panel-body">{["one", "two"].map((n) => <Fold key={n} title="The others">{n}</Fold>)}</div>;
    const router = createMemoryRouter([{ element: <Around />, children: [{ path: "/orders", element: <Folds /> }, { path: "/data", element: "Data" }] }], { initialEntries: ["/orders"] });
    render(<HadiProvider locale="en-GB"><RouterProvider router={router} /></HadiProvider>);
    const all = () => [...document.querySelectorAll("details")];
    // Enter on it is a click, and the browser opens it after everybody has heard that.
    await userEvent.click(all()[1]!.querySelector("summary")!);
    await waitFor(() => expect(all().map((d) => d.open)).toEqual([false, true]));
    await act(() => new Promise((r) => setTimeout(r, 20)));
    await act(() => router.navigate("/data"));
    await act(() => router.navigate(-1));
    await waitFor(() => expect(all().map((d) => d.open)).toEqual([false, true]));
    // And one that was closed again stays closed.
    await userEvent.click(all()[1]!.querySelector("summary")!);
    await act(() => new Promise((r) => setTimeout(r, 20)));
    await act(() => router.navigate("/data"));
    await act(() => router.navigate(-1));
    await act(() => new Promise((r) => setTimeout(r, 150)));
    expect(all().map((d) => d.open)).toEqual([false, false]);
  });
  it("puts the focus on what was pressed, also when it comes late or says the same as another, and leaves it alone once somebody presses anything", async () => {
    forgetPlaces();
    const Lines = () => {
      const [there, setThere] = useState(false);
      useEffect(() => {
        const timer = setTimeout(() => setThere(true), 20);
        return () => clearTimeout(timer);
      }, []);
      return <><input aria-label="Find" />{there && ["one", "two"].map((n) => <button key={n} data-testid={n}>Open it</button>)}</>;
    };
    const router = createMemoryRouter([{ element: <Around />, children: [{ path: "/orders", element: <Lines /> }, { path: "/data", element: "Data" }] }], { initialEntries: ["/orders"] });
    render(<RouterProvider router={router} />);
    fireEvent.click(await screen.findByTestId("two"));
    await act(() => router.navigate("/data"));
    await act(() => router.navigate(-1));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByTestId("two")));
    await act(() => router.navigate("/data"));
    await act(() => router.navigate(-1));
    screen.getByLabelText("Find").focus();
    fireEvent.keyDown(document.activeElement!, { key: "a" });
    await act(() => new Promise((r) => setTimeout(r, 200)));
    expect(document.activeElement).toBe(screen.getByLabelText("Find"));
  });
});
