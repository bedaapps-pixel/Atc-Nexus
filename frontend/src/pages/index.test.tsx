/** A page that was fetched before it is opened is drawn at once: nobody sees that something is on its way. */
import { render, screen, waitFor } from "@testing-library/react";
import { Suspense } from "react";
import { MemoryRouter } from "react-router";
import { expect, it, vi } from "vitest";

vi.mock("./GuideView", () => ({ GuideView: () => <p>The guide</p> }));
const { fetchPage, GuideView } = await import(".");
const drawn = () => (
  <MemoryRouter>
    <Suspense fallback={<p>On its way</p>}>
      <GuideView user={{} as never} />
    </Suspense>
  </MemoryRouter>
);

it("shows that it is on its way only when it is not here", async () => {
  const first = render(drawn());
  screen.getByText("On its way");
  await screen.findByText("The guide");
  const open = screen.getByText("The guide");
  first.rerender(drawn());
  expect(screen.getByText("The guide")).toBe(open); // an open page stays the one it is
  first.unmount();
  fetchPage("/guide");
  await waitFor(() => {
    const next = render(drawn());
    expect(next.container.textContent).toBe("The guide");
  });
});
