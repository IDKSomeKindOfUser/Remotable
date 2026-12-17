// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { JobList } from "@/app/_components/job-list";
import type { FeedItem } from "@/jobs/feed";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

afterEach(cleanup);

function item(brandColor?: string): FeedItem {
  return {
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
      brandColor,
    } as unknown as FeedItem["job"],
    result: {
      verdict: "maybe",
      countryBlocked: false,
      matched: ["React"],
      missingRequired: [],
      missingOptional: [],
    },
  };
}

function open(brandColor?: string) {
  render(<JobList items={[item(brandColor)]} country="KG" lang="en" />);
  fireEvent.click(screen.getByRole("button", { name: /Developer/, hidden: true }));
  return {
    card: document.querySelector(".card-cover") as HTMLElement,
    drawer: document.querySelector(".drawer-cover") as HTMLElement,
  };
}

describe("drawer cover", () => {
  it("takes the brand colour of the card", () => {
    const { drawer } = open("#2563eb");
    expect(drawer.classList.contains("card-cover-brand")).toBe(true);
    expect(drawer.style.getPropertyValue("--brand")).toBe("#2563eb");
    expect(drawer.className).not.toMatch(/tone-/);
  });

  it("keeps the tone of the card without a brand colour", () => {
    const { card, drawer } = open();
    const tone = card.className.match(/tone-\d/)?.[0];
    expect(tone).toBeDefined();
    expect(drawer.classList.contains(tone as string)).toBe(true);
    expect(drawer.classList.contains("card-cover-brand")).toBe(false);
  });

  // oklch moves the hue towards the surface: blue turned teal in the dark theme.
  it("mixes the brand colour in oklab, which keeps its hue", () => {
    const css = readFileSync("src/app/globals.css", "utf8");
    expect(css).toMatch(/\.card-cover-brand\s*\{[^}]*color-mix\(in oklab, var\(--brand\)/);
  });
});
