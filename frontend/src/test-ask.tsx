/** For the tests of the assistant: the application on the made-up server, with its panel, and what was sent. */
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, vi } from "vitest";
import { forget } from "./api/call";
import { App } from "./App";
import { pretend, type Scene } from "./made/server";
import { AI } from "./words/ask";

export const asked: { url: string; body?: Record<string, unknown> }[] = [];
export const posted = (url: string) => asked.filter((a) => a.url === url && a.body).map((a) => a.body!);
export const serve = (...scenes: Scene[]) => {
  const answer = pretend(...scenes);
  vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => {
    asked.push({ url, body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined });
    return answer(url, init);
  }));
};
export const open = (at: string) => {
  const router = createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: [at] });
  render(<RouterProvider router={router} />);
  return router;
};
export const panel = () => screen.findByRole("complementary", { name: AI.name });
export const say = async (words: string) => userEvent.type(within(await panel()).getByRole("textbox"), `${words}{Enter}`);

/** Stands once at the head of a file. */
export function askTests() {
  beforeEach(() => {
    vi.stubEnv("VITE_ON", "all");
    forget();
    localStorage.clear();
    asked.length = 0;
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
}
