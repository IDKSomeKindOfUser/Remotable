// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FeedFilters } from "@/app/_components/feed-filters";
import { JobCard } from "@/app/_components/job-card";
import { SearchField } from "@/app/_components/search-field";
import { TopMissing } from "@/app/_components/top-missing";
import { VerdictDrawer } from "@/app/_components/verdict-drawer";
import type { FeedItem } from "@/jobs/feed";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

afterEach(cleanup);

const item: FeedItem = {
  job: {
    source: "himalayas",
    externalId: "1",
    url: "https://example.com/jobs/1",
    title: "Developer",
    company: "Acme",
    location: { kind: "worldwide" },
    seniority: [],
    salary: null,
    publishedAt: new Date("2026-12-01T00:00:00Z"),
    skills: [],
  } as unknown as FeedItem["job"],
  result: {
    verdict: "maybe",
    countryBlocked: false,
    matched: ["React"],
    missingRequired: [],
    missingOptional: [],
  },
};

function renderSearch(value: string) {
  const changed = vi.fn();
  const view = render(
    <form>
      <SearchField lang="en" defaultValue={value} />
    </form>,
  );
  const form = view.container.querySelector("form") as HTMLFormElement;
  form.addEventListener("change", changed);
  const input = view.container.querySelector("input") as HTMLInputElement;
  return { ...view, input, changed };
}

const clearButton = () => screen.queryByRole("button", { name: "Clear search" });

describe("SearchField", () => {
  it("keeps the search input of the form", () => {
    const { input } = renderSearch("react");

    expect(input.id).toBe("q");
    expect(input.name).toBe("q");
    expect(input.type).toBe("search");
    expect(input.value).toBe("react");
  });

  it("offers clearing only when there is text", () => {
    const { input } = renderSearch("");
    expect(clearButton()).toBeNull();

    fireEvent.input(input, { target: { value: "vue" } });

    expect(clearButton()).not.toBeNull();
    expect(clearButton()?.getAttribute("type")).toBe("button");
  });

  it("empties the field, keeps the focus there and applies the empty search", () => {
    const { input, changed } = renderSearch("react");

    fireEvent.click(clearButton() as HTMLElement);

    expect(input.value).toBe("");
    expect(document.activeElement).toBe(input);
    expect(changed).toHaveBeenCalledTimes(1);
    expect(clearButton()).toBeNull();
  });

  it("dissolves a copy of the cleared text and then removes it", () => {
    const { container } = renderSearch("react");

    fireEvent.click(clearButton() as HTMLElement);
    const ghost = container.querySelector(".search-ghost") as HTMLElement;

    expect(ghost.textContent).toBe("react");
    expect(ghost.getAttribute("aria-hidden")).toBe("true");

    fireEvent.animationEnd(ghost);

    expect(container.querySelector(".search-ghost")).toBeNull();
  });
});

describe("card skeletons", () => {
  it("gives every card a placeholder that screen readers skip", () => {
    const { container } = render(<JobCard item={item} country="KG" lang="en" onOpen={() => {}} />);
    const skeleton = container.querySelector(".job-card > .card-skeleton");

    expect(skeleton?.getAttribute("aria-hidden")).toBe("true");
    expect(skeleton?.textContent).toBe("");
    expect(skeleton?.children.length).toBeGreaterThanOrEqual(3);
  });

  it("shows the placeholders while the form is busy", () => {
    const css = readFileSync("src/app/globals.css", "utf8");

    expect(css).toContain('.page-form[aria-busy="true"] .card-skeleton');
  });
});

describe("filter checkboxes", () => {
  it("keeps real checkboxes and draws the tick beside them", () => {
    const { container } = render(
      <FeedFilters
        lang="en"
        country="KG"
        verdicts={["fit"]}
        verdictCounts={{ fit: 1, maybe: 2, no: 3 }}
        levels={["Junior"]}
        seniority={[]}
        skills={["React"]}
      />,
    );
    const boxes = container.querySelectorAll<HTMLInputElement>('.checkrow input[type="checkbox"]');

    expect(boxes).toHaveLength(7);
    expect(
      Array.from(boxes)
        .filter((box) => box.name === "format")
        .map((box) => box.value),
    ).toEqual(["remote", "hybrid", "office"]);
    for (const box of boxes) {
      expect(box.nextElementSibling?.tagName.toLowerCase()).toBe("svg");
      expect(box.nextElementSibling?.getAttribute("aria-hidden")).toBe("true");
    }
    expect(
      Array.from(boxes)
        .filter((box) => box.checked)
        .map((box) => [box.name, box.value]),
    ).toEqual([["verdict", "fit"]]);
    expect((screen.getByLabelText("Junior") as HTMLInputElement).name).toBe("level");
  });
});

describe("missing skill counts", () => {
  const rows = (container: HTMLElement) => [...container.querySelectorAll("li .num")];

  it("shows a plain number at first", () => {
    const { container } = render(<TopMissing lang="en" skills={[{ name: "Go", count: 4 }]} />);

    expect(rows(container)[0]?.textContent).toBe("4");
    expect(container.querySelector(".subtle-old")).toBeNull();
  });

  it("swaps the old number for the new one softly, in the direction of the change", () => {
    const { container, rerender } = render(
      <TopMissing lang="en" skills={[{ name: "Go", count: 4 }]} />,
    );

    rerender(<TopMissing lang="en" skills={[{ name: "Go", count: 7 }]} />);
    const old = container.querySelector(".subtle-old") as HTMLElement;
    const next = container.querySelector(".subtle-new") as HTMLElement;

    expect(old.textContent).toBe("4");
    expect(old.getAttribute("aria-hidden")).toBe("true");
    expect(next.textContent).toBe("7");
    expect(
      (rows(container)[0]?.querySelector(".subtle-number") as HTMLElement).style.getPropertyValue(
        "--subtle-dir",
      ),
    ).toBe("1");

    fireEvent.animationEnd(next);

    expect(rows(container)[0]?.textContent).toBe("7");
    expect(container.querySelector(".subtle-old")).toBeNull();

    rerender(<TopMissing lang="en" skills={[{ name: "Go", count: 2 }]} />);

    expect(
      (container.querySelector(".subtle-number") as HTMLElement).style.getPropertyValue(
        "--subtle-dir",
      ),
    ).toBe("-1");
  });
});

describe("source link", () => {
  it("has an arrow that screen readers skip", () => {
    render(<VerdictDrawer item={item} country="KG" lang="en" onClose={() => {}} />);
    const link = screen.getByRole("link", { name: "Open on Himalayas", hidden: true });

    expect(link.classList.contains("source-link")).toBe(true);
    expect(link.querySelector("svg.source-arrow")?.getAttribute("aria-hidden")).toBe("true");
  });
});
