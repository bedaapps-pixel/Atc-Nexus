import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { engineer, mockFetch, renderApp } from "@/test/utils";

afterEach(() => vi.restoreAllMocks());

it("shows a new photo in the profile and the account menu, and the reason when one is refused", async () => {
  let refuse = true;
  mockFetch((url, init) => {
    if (url.endsWith("/auth/me/photo")) {
      if (init?.method === "DELETE") return { status: 200, body: { ...engineer, photo: null } };
      return refuse ? { status: 422, body: { code: "file_type", message: "Choose a JPEG, PNG or WebP picture." } } : { status: 200, body: { ...engineer, photo: "/api/v1/photos/2/abc" } };
    }
    if (url.endsWith("/auth/me")) return { status: 200, body: engineer };
    if (url.endsWith("/rules")) return { status: 200, body: { rule_version: "1", rules: [] } };
    return undefined;
  });
  const { container } = renderApp("/settings");
  const input = await screen.findByLabelText("Photo of Eng One");
  const file = new File(["x"], "me.png", { type: "image/png" });
  await userEvent.upload(input, file);
  expect(await screen.findByText("Choose a JPEG, PNG or WebP picture.")).toBeInTheDocument();
  refuse = false;
  await userEvent.upload(input, file);
  await waitFor(() => expect(container.querySelectorAll('img[src="/api/v1/photos/2/abc"]')).toHaveLength(2));
  refuse = true;
  await userEvent.upload(input, file);
  expect(await screen.findByText("Choose a JPEG, PNG or WebP picture.")).toBeInTheDocument();
  expect(container.querySelectorAll('img[src="/api/v1/photos/2/abc"]')).toHaveLength(2);
  await userEvent.click(screen.getByRole("button", { name: "Remove photo" }));
  await waitFor(() => expect(container.querySelectorAll("img[src*=photos]")).toHaveLength(0));
  expect(screen.getAllByText("EO").length).toBeGreaterThan(1);
});
