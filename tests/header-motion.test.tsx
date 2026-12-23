// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AccountControls } from "@/app/_components/account-controls";
import { LangToggle } from "@/app/_components/lang-toggle";
import { SkillsEditor } from "@/app/_components/skills-editor";
import { ThemeToggle } from "@/app/_components/theme-toggle";
import { VerdictDrawer } from "@/app/_components/verdict-drawer";
import type { FeedItem } from "@/jobs/feed";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  delete document.documentElement.dataset.langSwap;
  // biome-ignore lint/suspicious/noDocumentCookie: test cleanup of the cookie the toggle writes.
  document.cookie = "remotable_lang=; Path=/; Max-Age=0";
});

/** The tooltip that describes a control, checked to be a real role=tooltip. */
function tooltipOf(control: Element): HTMLElement {
  const id = control.getAttribute("aria-describedby");
  const tip = id === null ? null : document.getElementById(id);
  if (tip === null) throw new Error("the control has no described tooltip");
  expect(tip.getAttribute("role")).toBe("tooltip");
  return tip;
}

const item = {
  job: {
    source: "himalayas",
    externalId: "1",
    url: "https://example.com/jobs/1",
    title: "Frontend Developer",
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
} as FeedItem;

describe("tooltips", () => {
  it("describe the theme and language buttons without changing their names", () => {
    render(
      <>
        <ThemeToggle lang="en" />
        <LangToggle lang="en" />
      </>,
    );

    const theme = screen.getByRole("button", { name: "Switch theme" });
    const language = screen.getByRole("button", { name: "Language: RU" });

    expect(tooltipOf(theme).textContent).toBe("Switch theme");
    expect(tooltipOf(language).textContent).toBe("Language");
    expect(theme.getAttribute("title")).toBeNull();
    expect(tooltipOf(theme).id).not.toBe(tooltipOf(language).id);
  });

  it("describe the close button of the job panel", () => {
    render(
      <VerdictDrawer
        item={item}
        country="KG"
        lang="en"
        onClose={() => {}}
        loadDescription={async () => null}
      />,
    );

    const close = document.querySelector(".drawer-close") as HTMLElement;

    expect(tooltipOf(close).textContent).toBe(close.getAttribute("aria-label"));
  });

  it("describe the close button of the skills dialog", () => {
    render(<SkillsEditor lang="en" skills={[]} />);
    fireEvent.click(screen.getByRole("button", { name: "Add skills" }));

    const close = document.querySelector(".skills-dialog-head .icon-btn") as HTMLElement;

    expect(tooltipOf(close).textContent).toBe(close.getAttribute("aria-label"));
  });

  it("replace the title of the sign-in link", () => {
    render(<AccountControls lang="en" enabled login={null} signOut={async () => {}} />);

    const link = screen.getByRole("link", { name: "Sign in" });

    expect(link.getAttribute("title")).toBeNull();
    expect(tooltipOf(link).textContent).toBe("Sign in with GitHub to keep your skills and resume");
  });

  it("can be dismissed with Escape until focus leaves", () => {
    render(<ThemeToggle lang="en" />);
    const theme = screen.getByRole("button", { name: "Switch theme" });
    const wrap = theme.closest(".tip-wrap") as HTMLElement;

    fireEvent.keyDown(theme, { key: "Escape" });
    expect(wrap.hasAttribute("data-dismissed")).toBe(true);

    fireEvent.blur(theme);
    expect(wrap.hasAttribute("data-dismissed")).toBe(false);
  });
});

describe("soft language swap", () => {
  it("fades the old text out on click and the new text in when it arrives", async () => {
    vi.useFakeTimers();
    const view = render(<LangToggle lang="en" />);
    expect(document.documentElement.dataset.langSwap).toBeUndefined();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Language: RU" }));
    });
    expect(document.documentElement.dataset.langSwap).toBe("out");

    view.rerender(<LangToggle lang="ru" />);
    expect(document.documentElement.dataset.langSwap).toBe("in");

    await act(async () => {
      await vi.advanceTimersByTimeAsync(600);
    });
    expect(document.documentElement.dataset.langSwap).toBeUndefined();
  });

  it("shows the text again if the new language never arrives", async () => {
    vi.useFakeTimers();
    render(<LangToggle lang="en" />);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Language: RU" }));
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });

    expect(document.documentElement.dataset.langSwap).toBeUndefined();
  });
});

describe("header motion styles", () => {
  const css = readFileSync("src/app/globals.css", "utf8");

  it("shows a tooltip on keyboard focus", () => {
    expect(css).toContain(".tip-wrap:has(:focus-visible)");
  });

  it("styles the language swap and reveals the hero title", () => {
    expect(css).toContain('[data-lang-swap="out"]');
    expect(css).toContain('[data-lang-swap="in"]');
    expect(css).toContain("@keyframes hero-reveal");
  });
});
