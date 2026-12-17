// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { VerdictDrawer } from "@/app/_components/verdict-drawer";
import type { FeedItem } from "@/jobs/feed";
import type { VerdictResult } from "@/jobs/verdict";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

afterEach(cleanup);

function item(result: Partial<VerdictResult> = {}): FeedItem {
  return {
    job: {
      source: "himalayas",
      externalId: "1",
      url: "https://example.com/jobs/1",
      title: "Frontend Developer",
      company: "Acme",
      location: { kind: "worldwide" },
      seniority: ["Junior"],
      salary: null,
      publishedAt: new Date("2026-12-01T00:00:00Z"),
      skills: [],
    } as unknown as FeedItem["job"],
    result: {
      verdict: "maybe",
      countryBlocked: false,
      matched: ["React"],
      missingRequired: ["Docker"],
      missingOptional: [],
      ...result,
    },
  };
}

describe("VerdictDrawer", () => {
  it("stays closed without a job", () => {
    render(<VerdictDrawer item={null} country="KG" lang="en" onClose={() => {}} />);

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("heading")).toBeNull();
  });

  it("shows the job, its skill groups and the link to the source", () => {
    render(<VerdictDrawer item={item()} country="KG" lang="en" onClose={() => {}} />);

    const dialog = within(screen.getByRole("dialog", { name: "Frontend Developer" }));
    expect(dialog.getByRole("heading", { name: "You have" })).toBeTruthy();
    expect(dialog.getByText("React")).toBeTruthy();
    expect(dialog.getByRole("heading", { name: "Missing, required" })).toBeTruthy();
    expect(dialog.getByText("Docker")).toBeTruthy();
    expect(dialog.queryByRole("heading", { name: "Missing, nice to have" })).toBeNull();
    expect(dialog.queryByText(/not eligible/)).toBeNull();
    expect(dialog.getByRole("link", { name: /^Open on / }).getAttribute("href")).toBe(
      "https://example.com/jobs/1",
    );
  });

  it("shows how many of the job's skills you have, without a percent", () => {
    render(
      <VerdictDrawer
        item={item({ matched: ["React", "CSS"], missingOptional: ["Figma", "Jest"] })}
        country="KG"
        lang="en"
        onClose={() => {}}
      />,
    );

    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByRole("img", { name: "2 of 5 skills match" })).toBeTruthy();
    expect(dialog.queryByText(/%/)).toBeNull();
  });

  it("shows the skill count in Russian", () => {
    render(<VerdictDrawer item={item()} country="KG" lang="ru" onClose={() => {}} />);

    expect(screen.getByRole("img", { name: "Совпало навыков: 1 из 2" })).toBeTruthy();
  });

  it("has no skill ring when the job lists no skills", () => {
    render(
      <VerdictDrawer
        item={item({ matched: [], missingRequired: [] })}
        country="KG"
        lang="en"
        onClose={() => {}}
      />,
    );

    expect(screen.queryByRole("img", { name: /skills match/ })).toBeNull();
  });

  it("says when the country is not eligible", () => {
    render(
      <VerdictDrawer
        item={item({ verdict: "no", countryBlocked: true })}
        country="KG"
        lang="en"
        onClose={() => {}}
      />,
    );

    expect(screen.getByText("Kyrgyzstan not eligible")).toBeTruthy();
  });

  it.each(["Back", "Close"])("%s button closes it", (name) => {
    const onClose = vi.fn();
    render(<VerdictDrawer item={item()} country="KG" lang="en" onClose={onClose} />);

    fireEvent.click(screen.getByRole("button", { name }));

    expect(onClose).toHaveBeenCalled();
  });

  it("keeps the job in the panel while it slides out, then clears it", () => {
    vi.useFakeTimers();
    try {
      const { rerender } = render(
        <VerdictDrawer item={item()} country="KG" lang="en" onClose={() => {}} />,
      );

      rerender(<VerdictDrawer item={null} country="KG" lang="en" onClose={() => {}} />);
      expect(screen.getByText("Frontend Developer")).toBeTruthy();

      act(() => {
        vi.advanceTimersByTime(1000);
      });
      expect(screen.queryByText("Frontend Developer")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});
