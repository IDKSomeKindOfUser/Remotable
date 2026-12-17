// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { type ComponentProps, Suspense, use, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FeedForm } from "@/app/_components/feed-form";

vi.mock("next/form", () => ({
  default: ({
    replace,
    scroll,
    action,
    ...props
  }: ComponentProps<"form"> & Record<string, unknown>) => (
    <form data-replace={String(replace)} data-scroll={String(scroll)} {...props} />
  ),
}));

afterEach(cleanup);

function renderForm() {
  const submit = vi.spyOn(HTMLFormElement.prototype, "requestSubmit").mockImplementation(() => {});
  submit.mockClear();
  render(
    <FeedForm>
      <input aria-label="Search" type="search" name="q" />
      <input aria-label="Junior" type="checkbox" name="level" value="Junior" />
      <select aria-label="Sort" name="sort" defaultValue="fit">
        <option value="fit">Best</option>
        <option value="new">Newest</option>
      </select>
    </FeedForm>,
  );
  return submit;
}

describe("FeedForm", () => {
  it("applies a checkbox and a list as soon as they change", () => {
    const submit = renderForm();

    fireEvent.click(screen.getByLabelText("Junior"));
    fireEvent.change(screen.getByLabelText("Sort"), { target: { value: "new" } });

    expect(submit).toHaveBeenCalledTimes(2);
  });

  it("does not reload on every typed letter", () => {
    const submit = renderForm();

    fireEvent.input(screen.getByLabelText("Search"), { target: { value: "rea" } });

    expect(submit).not.toHaveBeenCalled();
  });

  it("keeps the scroll position and adds no history entry", () => {
    renderForm();
    const form = screen.getByLabelText("Sort").closest("form");

    expect(form?.getAttribute("data-scroll")).toBe("false");
    expect(form?.getAttribute("data-replace")).toBe("true");
  });
  it("marks the form busy until the new results arrive", async () => {
    let navigate: (next: Promise<void>) => void = () => {};
    let finish: () => void = () => {};
    function Results() {
      const [pending, setPending] = useState<Promise<void> | null>(null);
      navigate = setPending;
      if (pending !== null) use(pending);
      return <p>Results</p>;
    }
    // Like the router: the navigation suspends until the new page arrives.
    vi.spyOn(HTMLFormElement.prototype, "requestSubmit").mockImplementation(() => {
      navigate(
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
      );
    });
    render(
      <FeedForm>
        <input aria-label="Junior" type="checkbox" name="level" value="Junior" />
        <Suspense fallback={<p>Loading</p>}>
          <Results />
        </Suspense>
      </FeedForm>,
    );
    const form = screen.getByLabelText("Junior").closest("form");

    await act(async () => {
      fireEvent.click(screen.getByLabelText("Junior"));
    });
    expect(form?.getAttribute("aria-busy")).toBe("true");
    expect(screen.getByText("Results")).toBeTruthy();

    await act(async () => finish());
    await waitFor(() => expect(form?.hasAttribute("aria-busy")).toBe(false));
  });
});
