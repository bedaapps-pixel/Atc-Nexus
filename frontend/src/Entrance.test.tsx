import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Entrance } from "./Entrance";
import { works } from "./works";

vi.mock("./works", () => ({ works: vi.fn() }));
const stop = vi.fn(), sent = vi.fn();
const door = () => render(<Entrance><form onSubmit={(e) => { e.preventDefault(); sent(); }}><input aria-label="Name" /><button>Sign in</button></form></Entrance>);
const state = () => document.querySelector<HTMLElement>(".nx-entrance")!.dataset.picture;
const mark = () => document.querySelector(".nx-entrance-mark");
beforeEach(() => { vi.mocked(works).mockReset().mockReturnValue(stop); stop.mockReset(); sent.mockReset(); });
afterEach(() => vi.restoreAllMocks());

test("signing in waits for nothing of the picture", async () => {
  door();
  expect(state()).toBe("comes");
  await userEvent.type(screen.getByLabelText("Name"), "ann{Enter}");
  expect(sent).toHaveBeenCalledOnce();
  await waitFor(() => expect(state()).toBe("drawn"));
  expect(screen.getByLabelText<HTMLInputElement>("Name").value).toBe("ann");
  expect(mark()).toBeNull();
});

test.each([
  ["this computer can't draw it", () => null],
  ["it breaks", () => { throw new Error("no shader"); }],
])("the mark stands in the place of the picture where %s", async (_, answer) => {
  vi.mocked(works).mockImplementation(answer);
  door();
  await waitFor(() => expect(state()).toBe("none"));
  expect(mark()).not.toBeNull();
  await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
  expect(sent).toHaveBeenCalledOnce();
});

test("the mark comes when the computer takes the picture back", async () => {
  door();
  await waitFor(() => expect(state()).toBe("drawn"));
  document.querySelector("canvas")!.dispatchEvent(new Event("webglcontextlost"));
  await waitFor(() => expect(mark()).not.toBeNull());
  expect(stop).toHaveBeenCalledOnce();
});

test("a picture that comes too late is not begun", async () => {
  door().unmount();
  await import("./works");
  await Promise.resolve();
  expect(works).not.toHaveBeenCalled();
});

test("nothing is drawn any more once somebody is in", async () => {
  const { unmount } = door();
  await waitFor(() => expect(state()).toBe("drawn"));
  unmount();
  expect(stop).toHaveBeenCalledOnce();
});
