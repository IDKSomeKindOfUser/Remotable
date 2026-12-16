// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FeedFilters } from "@/app/_components/feed-filters";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

afterEach(cleanup);

function renderFilters(props: Partial<ComponentProps<typeof FeedFilters>> = {}) {
  render(
    <form aria-label="feed">
      <FeedFilters
        lang="en"
        country="KG"
        verdicts={[]}
        verdictCounts={{ fit: 3, maybe: 2, no: 1 }}
        levels={["Junior", "Senior"]}
        seniority={[]}
        skills={[]}
        {...props}
      />
    </form>,
  );
  const form = screen.getByRole<HTMLFormElement>("form", { name: "feed" });
  return () => new FormData(form);
}

describe("FeedFilters", () => {
  it("sends the current filters with the form", () => {
    const data = renderFilters({ verdicts: ["fit"], seniority: ["Junior"], minSalary: 50000 });

    expect(data().get("country")).toBe("KG");
    expect(data().getAll("verdict")).toEqual(["fit"]);
    expect(data().getAll("level")).toEqual(["Junior"]);
    expect(data().get("salary")).toBe("50000");
  });

  it("sends what the visitor changes", () => {
    const data = renderFilters();

    fireEvent.change(screen.getByLabelText("Country"), { target: { value: "DE" } });
    fireEvent.click(screen.getByRole("checkbox", { name: /Worth a try/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Senior" }));
    fireEvent.change(screen.getByLabelText(/Minimum yearly salary/), {
      target: { value: "80000" },
    });

    expect(data().get("country")).toBe("DE");
    expect(data().getAll("verdict")).toEqual(["maybe"]);
    expect(data().getAll("level")).toEqual(["Senior"]);
    expect(data().get("salary")).toBe("80000");
  });

  it("shows how many jobs each verdict has", () => {
    renderFilters();

    expect(screen.getByRole("checkbox", { name: "You fit 3" })).toBeTruthy();
    expect(screen.getByRole("checkbox", { name: "Not a fit 1" })).toBeTruthy();
  });

  it("hides seniority when no job has a level", () => {
    renderFilters({ levels: [] });

    expect(screen.queryByRole("group", { name: "Seniority" })).toBeNull();
  });
});
