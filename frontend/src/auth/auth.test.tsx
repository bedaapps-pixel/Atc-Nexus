import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { visibleNav } from "@/layout/nav";
import { admin, engineer, mockFetch, renderApp } from "@/test/utils";
import { safeNext } from "./LoginPage";

describe("sign-in flow", () => {
  it("sends anonymous users to sign-in and keeps the target page", async () => {
    mockFetch((url) => (url.endsWith("/auth/me") ? { status: 401, body: { code: "not_authenticated", message: "x" } } : undefined));
    const { router } = renderApp("/admin/users");
    await screen.findByRole("heading", { name: "Sign in" });
    expect(router.state.location.pathname).toBe("/login");
    expect(router.state.location.search).toBe("?next=%2Fadmin%2Fusers");
  });

  it("validates, shows server errors and signs in", async () => {
    let signedIn = false;
    mockFetch((url, init) => {
      if (url.endsWith("/auth/me")) return signedIn ? { status: 200, body: engineer } : { status: 401, body: {} };
      if (url.endsWith("/auth/login")) {
        const body = JSON.parse(String(init?.body));
        if (body.password !== "right-password") return { status: 401, body: { code: "invalid_credentials", message: "Username or password is not correct." } };
        signedIn = true;
        return { status: 200, body: engineer };
      }
      if (url.includes("/auth/me/preferences")) return { status: 200, body: engineer };
      return undefined;
    });
    const user = userEvent.setup();
    const { router } = renderApp("/login");
    await user.click(await screen.findByRole("button", { name: "Sign in" }));
    expect(await screen.findByText("Enter your username.")).toBeInTheDocument();

    await user.type(screen.getByLabelText("Username"), "eng1");
    await user.type(screen.getByLabelText("Password"), "wrong");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Username or password is not correct.");
    expect(screen.getByLabelText("Password")).toHaveValue("");

    await user.type(screen.getByLabelText("Password"), "right-password");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
    expect(await screen.findByRole("navigation", { name: "Main" })).toBeInTheDocument();
  });

  it("forces a temporary password to be changed before anything else", async () => {
    mockFetch((url) => (url.endsWith("/auth/me") ? { status: 200, body: { ...engineer, must_change_password: true } } : undefined));
    const { router } = renderApp("/material-plan");
    expect(await screen.findByRole("heading", { name: "Set your password" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/account/password");
  });

  it("refuses open redirects after sign-in", () => {
    expect(safeNext("//evil.example")).toBe("/");
    expect(safeNext("https://evil.example")).toBe("/");
    expect(safeNext("/admin/users?x=1")).toBe("/admin/users?x=1");
    expect(safeNext(null)).toBe("/");
  });
});

describe("navigation by permission", () => {
  it("hides administration from engineers and shows it to Super Admins", () => {
    const eng = visibleNav(engineer.capabilities).map((n) => n.label);
    expect(eng).not.toContain("Users & Permissions");
    expect(eng).not.toContain("Activity Log");
    expect(eng).toContain("Settings");
    expect(visibleNav(admin.capabilities).map((n) => n.label)).toEqual(expect.arrayContaining(["Users & Permissions", "Activity Log"]));
  });

  it("shows a no-access page when an engineer opens an admin URL", async () => {
    mockFetch((url) => (url.endsWith("/auth/me") ? { status: 200, body: engineer } : undefined));
    renderApp("/admin/users");
    expect(await screen.findByText("You do not have access to this page")).toBeInTheDocument();
  });

  it("returns to sign-in when the session ends mid-use", async () => {
    let alive = true;
    mockFetch((url) => {
      if (url.endsWith("/auth/me")) return alive ? { status: 200, body: admin } : { status: 401, body: {} };
      if (url.endsWith("/users/")) return { status: 401, body: { code: "not_authenticated", message: "x" } };
      return undefined;
    });
    const { router } = renderApp("/admin/users");
    alive = false;
    await waitFor(() => expect(router.state.location.pathname).toBe("/login"));
  });
});
