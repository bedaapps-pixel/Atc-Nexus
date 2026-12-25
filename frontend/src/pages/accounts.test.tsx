/** Accounts, Who may do what and My account (T119), on the real answers of src/made/team.ts. What the server refuses by itself: backend/tests/test_accounts.py. */
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { forget } from "../api/call";
import { App } from "../App";
import { pretend, type Scene } from "../made/server";
import { teamAnswers } from "../made/team";
import { square } from "../photo";
import { ACCOUNTS, CLOSE, HAS, MAKE, ME, OPEN, PANEL, PASSWORD, RIGHTS, ROLES, SAID, TABLE } from "../words/team";

vi.mock("../photo", () => ({ square: vi.fn() }));

let asked: { url: string; body?: Record<string, unknown> }[] = [];
let answer: typeof fetch;
const serve = (...scenes: Scene[]) => {
  answer = pretend(...scenes);
  vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => {
    asked.push({ url, body: typeof init?.body === "string" ? JSON.parse(init.body) : init?.body ? { sent: init.body } : undefined });
    return answer(url, init);
  }));
};
/** Somebody else does this at the same time, in another window. */
const another = (url: string, body: object) => answer(url, { method: "POST", body: JSON.stringify(body) });
const open = (at = "/settings/accounts") => {
  const router = createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: [at] });
  render(<RouterProvider router={router} />);
  return router;
};
beforeEach(() => {
  vi.stubEnv("VITE_ON", "all");
  forget();
  localStorage.clear();
  asked = [];
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

const { accounts, rights } = teamAnswers.accounts;
const omar = accounts.find((a) => a.name === "omar")!;
const faisal = accounts.find((a) => a.name === "faisal")!;
const PASS = teamAnswers.made.password;
const rows = () =>
  waitFor(async () => {
    const all = [...(await screen.findByRole("table", { name: ACCOUNTS.title })).querySelectorAll("tbody tr:not([aria-hidden])")].map((r) => [...r.children].map((c) => c.textContent));
    expect(all.length).toBeGreaterThan(0);
    return all;
  });
/** The panel of that person, as soon as it is drawn. */
const panel = (title: string) =>
  waitFor(() => {
    const side = within(screen.getByRole("complementary"));
    side.getByRole("heading", { name: title });
    return side;
  });
const press = (name: string | RegExp, where: { getByRole: typeof screen.getByRole } = screen) => userEvent.click(where.getByRole("button", { name }));
const box = (side: { getByRole: typeof screen.getByRole }, name: string) => side.getByRole<HTMLInputElement>("checkbox", { name: new RegExp(`^${name}`) });
/** In the question that is asked before something is done. */
const agree = async (name: string) => userEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name }));
const posted = (url: string) => asked.filter((a) => a.url === url && a.body).map((a) => a.body!);

it("the names of the roles and of the rights are those of the server", () => {
  expect(Object.fromEntries(rights.map((r) => [r.right, r.words]))).toEqual(Object.fromEntries(Object.entries(RIGHTS).map(([k, r]) => [k, r.label])));
  expect(rights.map((r) => r.right)).toEqual(Object.keys(RIGHTS));
});

describe("the list", () => {
  it("says of each the role, what was given beside it, the last sign-in, the open tasks and the state", async () => {
    serve();
    open();
    const all = await rows();
    expect(all.map((r) => r[0]).join()).toMatch(/Ann Planner.*Faisal Al-Harbi.*Huda Viewer.*Omar Planner.*Rana Reader.*Sami Long-Gone/);
    expect(all[1]!.slice(1)).toEqual(["Viewer", "Take Excel files", "Supply chain", "Never", "0", "Waits for the first sign-in"]);
    expect(all[3]!.slice(1, 6)).toEqual(["Engineer", "None", "Planner", "Never", "1"]);
    expect(all[5]!.at(-1)).toBe("Closed");
    expect(screen.getByRole("tab", { name: /^Accounts/ }).textContent).toBe("Accounts5"); // the closed one is not counted
    expect(screen.getByText(ACCOUNTS.foot)).toBeTruthy();
  });
  it("is searched by name and department, and says when nobody fits", async () => {
    serve();
    const router = open("/settings/accounts?q=supply");
    expect((await rows()).map((r) => r[0])).toEqual([expect.stringContaining("Faisal Al-Harbi")]);
    await router.navigate("/settings/accounts?q=nobody");
    await screen.findByText(ACCOUNTS.noneFits);
    await press("Take the filters off");
    await waitFor(async () => expect(await rows()).toHaveLength(6));
  });
  it("the server fails: it says so and can be asked again", async () => {
    serve("failed");
    open();
    expect(await screen.findByText(ACCOUNTS.failed)).toBeTruthy();
    cleanup();
    open("/settings/rights");
    expect(await screen.findByText(TABLE.failed)).toBeTruthy();
  });
});

describe("making an account", () => {
  const fill = async () => {
    const side = await panel(ACCOUNTS.add);
    await userEvent.type(side.getByLabelText(SAID.name), "lena");
    await userEvent.type(side.getByLabelText(SAID.fullName), "Lena Buyer");
    return side;
  };
  it("begins with nothing given, shows the password once with a button that copies it, and not again", async () => {
    serve();
    const copied = vi.fn(() => Promise.resolve());
    const router = open();
    await rows();
    vi.stubGlobal("navigator", Object.assign(Object.create(navigator) as Navigator, { clipboard: { writeText: copied } }));
    await press(ACCOUNTS.add);
    const side = await fill();
    expect(side.getByLabelText<HTMLSelectElement>(PANEL.role).value).toBe("viewer");
    expect(box(side, RIGHTS.export.label).checked).toBe(false); // nobody gets it without a tick
    await userEvent.click(box(side, RIGHTS.export.label));
    expect(side.getByText("Lena Buyer may: Look at every page, Take part in tasks, Take Excel files.")).toBeTruthy();
    await press(MAKE.save, side);
    const made = await panel(MAKE.done("Lena Buyer"));
    expect(posted("/api/accounts")).toEqual([{ name: "lena", fullName: "Lena Buyer", role: "viewer", given: ["export"], position: "", department: "", email: "", key: expect.stringMatching(/^[\da-f-]{36}$/) as string }]);
    expect(made.getByText(PASS)).toBeTruthy();
    expect(document.activeElement).toBe(made.getByRole("heading", { name: MAKE.done("Lena Buyer") }));
    await press(PASSWORD.copy, made);
    expect(copied).toHaveBeenCalledWith(PASS);
    // The panel of the account that is there now does not know it, nor does the form when it is opened again.
    await press(MAKE.open, made);
    await panel("Lena Buyer");
    expect(document.body.textContent).not.toContain(PASS);
    expect(router.state.location.search).toBe("?open=7");
    await press(ACCOUNTS.add);
    await panel(ACCOUNTS.add);
    expect(document.body.textContent).not.toContain(PASS);
    expect(JSON.stringify([{ ...localStorage }, { ...sessionStorage }])).not.toContain(PASS);
  });
  it("closed with the panel, the password is gone", async () => {
    serve();
    open("/settings/accounts?open=new");
    await press(MAKE.save, await fill());
    await screen.findByText(PASS);
    await press("Close");
    await waitFor(() => expect(screen.queryByRole("complementary")).toBeNull());
    expect(document.body.textContent).not.toContain(PASS);
    expect((await rows()).some((r) => r[0]!.includes("Lena Buyer"))).toBe(true);
  });
  it("a name that is taken stands at its box, with the focus, and the same press is sent once more with one key", async () => {
    serve();
    open("/settings/accounts?open=new");
    const side = await panel(ACCOUNTS.add);
    await userEvent.type(side.getByLabelText(SAID.name), "omar");
    await userEvent.type(side.getByLabelText(SAID.fullName), "Another Omar");
    await press(MAKE.save, side);
    expect(await side.findByText(teamAnswers.refusals.taken.body.message)).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(side.getByLabelText(SAID.name)));
    await userEvent.type(side.getByLabelText(SAID.name), "2");
    await press(MAKE.save, side);
    await panel(MAKE.done("Another Omar"));
    const [first, second] = posted("/api/accounts");
    expect(first!.key).toBe(second!.key);
  });
});

describe("the panel of an account", () => {
  it("ticks what comes with the role, says what the role can never have, and lets the rest be given", async () => {
    serve();
    open(`/settings/accounts?open=${faisal.id}`);
    const side = await panel("Faisal Al-Harbi");
    const read = box(side, RIGHTS.read.label);
    const [export_, publish] = [box(side, RIGHTS.export.label), box(side, RIGHTS.publish.label)];
    expect([read.checked, read.disabled, export_.checked, export_.disabled, publish.checked, publish.disabled]).toEqual([true, true, true, false, false, true]);
    expect(side.getAllByText(PANEL.withRole)).toHaveLength(rights.filter((r) => r.viewer === "yes").length);
    expect(side.getAllByText(PANEL.notWithRole)).toHaveLength(rights.filter((r) => r.viewer === "no").length - 1); // how Nexus counts is nobody's, and no right to give
    expect(side.queryByRole("button", { name: PANEL.save })).toBeNull();
  });
  it("says before it is saved what the person gets and loses, and sends all of it with the version", async () => {
    serve();
    open(`/settings/accounts?open=${faisal.id}`);
    const side = await panel("Faisal Al-Harbi");
    await userEvent.click(box(side, RIGHTS.export.label));
    expect(side.getByText(PANEL.loses("Faisal Al-Harbi", "Take Excel files"))).toBeTruthy();
    await userEvent.selectOptions(side.getByLabelText(PANEL.role), "super_admin");
    expect(side.getByText(PANEL.gets("Faisal Al-Harbi", rights.filter((r) => r.super_admin === "yes" && r.viewer !== "yes" && r.right !== "export").map((r) => r.words).join(", ")))).toBeTruthy();
    expect(side.queryByText(PANEL.signedOut("Faisal Al-Harbi"))).toBeNull();
    await userEvent.selectOptions(side.getByLabelText(PANEL.role), "viewer");
    await press(PANEL.save, side);
    await waitFor(() => expect(side.queryByRole("button", { name: PANEL.save })).toBeNull());
    expect(posted(`/api/accounts/${faisal.id}`)).toEqual([{ fullName: "Faisal Al-Harbi", role: "viewer", given: [], position: "", department: "Supply chain", email: "", version: faisal.version }]);
    expect((await rows())[1]!.join()).toContain("Faisal Al-Harbi");
    expect(box(side, RIGHTS.export.label).checked).toBe(false);
  });
  it("a lower role: it says that the person is signed out, and Undo takes all of it back", async () => {
    serve();
    open(`/settings/accounts?open=${omar.id}`);
    const side = await panel("Omar Planner");
    await userEvent.selectOptions(side.getByLabelText(PANEL.role), "viewer");
    expect(side.getByText(PANEL.signedOut("Omar Planner"))).toBeTruthy();
    expect(side.getByText(PANEL.loses("Omar Planner", `${RIGHTS.export.label}, ${RIGHTS.reasons.label}`))).toBeTruthy();
    await press(PANEL.back, side);
    expect(side.getByLabelText<HTMLSelectElement>(PANEL.role).value).toBe("engineer");
    expect(posted(`/api/accounts/${omar.id}`)).toEqual([]);
  });
  it("of the last Super Admin the role stays and the account stays open, and it says why before anybody tries", async () => {
    serve();
    open("/settings/accounts?open=1");
    const side = await panel("Ann Planner");
    expect(side.getByLabelText<HTMLSelectElement>(PANEL.role).disabled).toBe(true);
    expect(side.getAllByText(PANEL.last)).toHaveLength(2); // at the role, and where it would be closed
    expect(side.queryByRole("button", { name: CLOSE.title })).toBeNull();
    // It is one's own too: a password that is given would go round the present one.
    expect(side.queryByRole("button", { name: PASSWORD.button })).toBeNull();
    expect(side.getByRole("link", { name: ME.title }).getAttribute("href")).toBe("/account");
  });
  it("two people change one account: the second sees what the first did, and nothing of theirs is written", async () => {
    serve();
    open(`/settings/accounts?open=${omar.id}`);
    const side = await panel("Omar Planner");
    await userEvent.selectOptions(side.getByLabelText(PANEL.role), "super_admin");
    await another(`/api/accounts/${omar.id}`, { ...omar, role: "viewer", given: ["export"], department: "Stores" });
    await press(PANEL.save, side);
    expect((await side.findByText(/Somebody changed this account after this page read it/)).textContent).toBeTruthy();
    expect(side.getByText(PANEL.now(PANEL.role, ROLES.engineer, ROLES.viewer))).toBeTruthy();
    expect(side.getByText(PANEL.now(ACCOUNTS.columns.given, ACCOUNTS.none, RIGHTS.export.label))).toBeTruthy();
    expect(side.getByText(PANEL.now(SAID.department, ACCOUNTS.none, "Stores"))).toBeTruthy();
    expect(side.getByLabelText<HTMLSelectElement>(PANEL.role).value).toBe("viewer");
    // Decided again, on what is there now.
    await userEvent.selectOptions(side.getByLabelText(PANEL.role), "engineer");
    await press(PANEL.save, side);
    await waitFor(() => expect(side.queryByText(/Somebody changed this account/)).toBeNull());
    expect(posted(`/api/accounts/${omar.id}`).map((b) => [b.role, b.version])).toEqual([["super_admin", omar.version], ["engineer", omar.version + 1]]);
  });
  it("a new password: asked first, shown once, and what is ticked and not saved stays", async () => {
    serve();
    const router = open(`/settings/accounts?open=${faisal.id}`);
    const side = await panel("Faisal Al-Harbi");
    await userEvent.click(box(side, RIGHTS.export.label));
    await press(PASSWORD.button, side);
    await agree(PASSWORD.confirm);
    expect(await side.findByText(PASS)).toBeTruthy();
    await press(PANEL.save, side);
    await waitFor(() => expect(posted(`/api/accounts/${faisal.id}`)).toHaveLength(1));
    expect(posted(`/api/accounts/${faisal.id}`)[0]).toMatchObject({ given: [], version: faisal.version + 1 });
    await router.navigate(`/settings/accounts?open=${omar.id}`);
    await panel("Omar Planner");
    await router.navigate(`/settings/accounts?open=${faisal.id}`);
    await panel("Faisal Al-Harbi");
    expect(document.body.textContent).not.toContain(PASS);
  });
  it("closing asks who takes over the open tasks and names their number, and the account opens again", async () => {
    serve();
    open(`/settings/accounts?open=${omar.id}`);
    const side = await panel("Omar Planner");
    await side.findByRole("option", { name: "Huda Viewer" });
    const taker = side.getByLabelText(CLOSE.to(1));
    expect(within(taker).queryByRole("option", { name: "Omar Planner" })).toBeNull();
    expect(within(taker).queryByRole("option", { name: "Sami Long-Gone" })).toBeNull(); // closed
    await press(CLOSE.title, side);
    expect(side.getByText(CLOSE.missing(1))).toBeTruthy();
    expect(document.activeElement).toBe(taker);
    expect(screen.queryByRole("alertdialog")).toBeNull();
    await userEvent.selectOptions(taker, "Huda Viewer");
    await press(CLOSE.title, side);
    expect((await screen.findByRole("alertdialog")).textContent).toContain(CLOSE.body("Omar Planner", 1, "Huda Viewer"));
    await agree(CLOSE.title);
    await side.findByRole("button", { name: OPEN.title });
    expect(posted(`/api/accounts/${omar.id}/close`)).toEqual([{ version: omar.version, handTo: 6 }]);
    expect(side.queryByRole("combobox")).toBeNull(); // nothing of a closed one is changed
    await press(OPEN.title, side);
    await side.findByRole("button", { name: PASSWORD.button });
  });
  it("a task that came meanwhile: closing is refused, and then the panel asks who takes it", async () => {
    serve();
    open(`/settings/accounts?open=${faisal.id}`);
    const side = await panel("Faisal Al-Harbi");
    expect(side.queryByLabelText(CLOSE.to(1))).toBeNull();
    await another("/api/tasks", { title: "Ask again", words: "", due: null, who: faisal.id, about: null, key: crypto.randomUUID() });
    await press(CLOSE.title, side);
    await agree(CLOSE.title);
    expect(await side.findByLabelText(CLOSE.to(1))).toBeTruthy();
    expect(side.getByText(/Faisal Al-Harbi has open tasks: 1/)).toBeTruthy();
  });
  it("an address of nobody says so", async () => {
    serve();
    open("/settings/accounts?open=99");
    await panel(PANEL.gone);
  });
});

describe("who sees it", () => {
  it("whoever has not the right sees neither the views nor their addresses, and nothing is asked for", async () => {
    serve("reads");
    open("/settings/rules");
    await screen.findByRole("tab", { name: /How Nexus counts/ });
    expect(screen.queryByRole("tab", { name: /Accounts|Who may do what/ })).toBeNull();
    for (const at of ["/settings/accounts", "/settings/rights"]) {
      cleanup();
      open(at);
      await screen.findByRole("button", { name: "Open the materials" });
    }
    expect(asked.some((a) => a.url.startsWith("/api/accounts"))).toBe(false);
  });
  it("switched off, no address, no tab and no line of the menu is there", async () => {
    vi.stubEnv("VITE_ON", "settings,overview");
    serve("noplan");
    open("/settings");
    await screen.findByText("No plan yet");
    expect(screen.queryByRole("tablist")).toBeNull();
    await press(/^Account of/);
    await screen.findByRole("menuitem", { name: "Change my password" });
    expect(screen.queryByRole("menuitem", { name: ME.title })).toBeNull();
    for (const at of ["/settings/accounts", "/settings/rights", "/account"]) {
      cleanup();
      open(at);
      await screen.findByRole("button", { name: "Open the materials" });
    }
  });
  it("before the first plan Settings leads to the accounts all the same", async () => {
    serve("noplan");
    open("/settings");
    await screen.findByText("No plan yet");
    await userEvent.click(screen.getByRole("tab", { name: ACCOUNTS.title }));
    expect(await rows()).toHaveLength(6);
  });
});

it("Who may do what is the table of the server, right by right", async () => {
  serve();
  open("/settings/rights");
  const table = await screen.findByRole("table", { name: TABLE.title });
  const said = [...table.querySelectorAll("tbody tr")].map((r) => [...r.children].map((c, i) => (i ? c.textContent : c.querySelector("strong")!.textContent)));
  expect(said).toEqual(rights.map((r) => [r.words, HAS[r.super_admin].label, HAS[r.engineer].label, HAS[r.viewer].label]));
});

describe("My account", () => {
  it("opens from the menu, says what one may do, and changes what is said of oneself", async () => {
    serve("reads");
    open("/settings/rules");
    await userEvent.click(await screen.findByRole("button", { name: "Account of Rana Reader" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: ME.title }));
    const name = await screen.findByLabelText(SAID.fullName);
    await waitFor(() => expect(document.title).toBe("My account · Nexus"));
    expect([...document.querySelectorAll(".nx-may li")].map((l) => l.textContent)).toEqual(["Look at every page", "Take part in tasks", "Take Excel files"]);
    expect(screen.queryByRole("combobox", { name: PANEL.role })).toBeNull(); // the role is for others to change
    await userEvent.clear(name);
    await userEvent.type(name, "Rana Quality");
    await userEvent.type(screen.getByLabelText(/^E-mail/), "nothing");
    await press(ME.save);
    expect(await screen.findByText(teamAnswers.refusals.email.body.message)).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText(/^E-mail/)));
    await userEvent.type(screen.getByLabelText(/^E-mail/), "@example.com");
    await press(ME.save);
    await screen.findByText(ME.saved);
    expect(posted("/api/me/profile").at(-1)).toEqual({ fullName: "Rana Quality", position: "", department: "", email: "nothing@example.com", version: 2 });
    expect(asked.filter((a) => a.url === "/api/me")).toHaveLength(2); // the frame asks for the name anew
  });
  it("changed by a Super Admin meanwhile: it says so and shows what is there now", async () => {
    serve("another");
    open("/account");
    await userEvent.type(await screen.findByLabelText(/^Department/), "Quality");
    await press(ME.save);
    expect(await screen.findByText(ME.meanwhile)).toBeTruthy();
    expect(screen.getByLabelText<HTMLInputElement>(/^Position/).value).toBe("Planning engineer");
    expect(screen.getByLabelText<HTMLInputElement>(/^Department/).value).toBe("");
  });
  it("a photo is cut before it is sent, and what is no photo is not sent", async () => {
    serve();
    open("/account");
    const file = await screen.findByLabelText<HTMLInputElement>(ME.photo);
    const cut = new Blob(["cut"], { type: "image/jpeg" });
    vi.mocked(square).mockResolvedValueOnce(null).mockResolvedValueOnce(cut);
    const photo = new File(["large"], "me.jpg", { type: "image/jpeg" });
    await userEvent.upload(file, photo);
    expect(await screen.findByText(ME.noPhoto)).toBeTruthy();
    expect(posted("/api/me/photo")).toEqual([]);
    await userEvent.upload(file, photo);
    await screen.findByText(ME.photoDone);
    expect(posted("/api/me/photo")).toEqual([{ sent: cut }]);
  });
  it("the password is changed from here too", async () => {
    serve();
    open("/account");
    await userEvent.click(await screen.findByRole("button", { name: ME.change }));
    expect(await screen.findByRole("dialog", { name: "Change my password" })).toBeTruthy();
  });
});
