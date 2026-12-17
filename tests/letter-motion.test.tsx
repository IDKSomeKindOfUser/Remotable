// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { VerdictDrawer } from "@/app/_components/verdict-drawer";
import type { FeedItem } from "@/jobs/feed";

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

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
    missingRequired: ["Docker"],
    missingOptional: [],
  },
} as FeedItem;

type Improve = NonNullable<Parameters<typeof VerdictDrawer>[0]["improve"]>;

async function openLetter(improve?: Improve) {
  render(
    <VerdictDrawer
      item={item}
      country="KG"
      lang="en"
      onClose={() => {}}
      loadDescription={async () => null}
      improve={improve}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Cover letter" }));
  await waitFor(() => expect(screen.getByRole("textbox", { name: "Letter text" })).toBeTruthy());
}

const button = (name: string) => screen.queryByRole("button", { name });

async function click(name: string) {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
  });
}

async function wait(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

function clipboard(write: () => Promise<void>) {
  vi.spyOn(navigator.clipboard, "writeText").mockImplementation(write);
}

describe("copy button", () => {
  it("says it has copied and returns to its own label two seconds later", async () => {
    clipboard(async () => {});
    await openLetter();
    vi.useFakeTimers();

    await click("Copy letter");

    expect(button("Copied")).toBeTruthy();
    await wait(1900);
    expect(button("Copied")).toBeTruthy();
    await wait(200);
    expect(button("Copy letter")).toBeTruthy();
    expect(screen.queryByText("Copied")).toBeNull();
  });

  it("starts the two seconds again on another click", async () => {
    clipboard(async () => {});
    await openLetter();
    vi.useFakeTimers();

    await click("Copy letter");
    await wait(1500);
    await click("Copied");
    await wait(1500);

    expect(button("Copied")).toBeTruthy();
    await wait(600);
    expect(button("Copy letter")).toBeTruthy();
  });

  it("is reset when the letter is written again", async () => {
    clipboard(async () => {});
    await openLetter();
    await click("Copy letter");

    await click("Cover letter");

    expect(button("Copy letter")).toBeTruthy();
  });

  it("leaves the announcement to the toast", async () => {
    clipboard(async () => {});
    await openLetter();
    await click("Copy letter");

    expect(screen.getByText("Copied").closest('[aria-live="polite"]')).toBeNull();
  });
});

describe("errors under the letter", () => {
  it("shake as an alert when copying fails, and again on the next try", async () => {
    clipboard(async () => {
      throw new Error("denied");
    });
    await openLetter();

    await click("Copy letter");
    const first = screen.getByRole("alert");
    expect(first.textContent).toContain("Could not copy");
    expect(first.classList.contains("shake")).toBe(true);
    expect(button("Copy letter")).toBeTruthy();

    await click("Copy letter");
    // A new node, so that the animation runs from the start.
    expect(screen.getByRole("alert")).not.toBe(first);
  });

  it("shake as an alert when the AI does not help", async () => {
    await openLetter(async () => null);

    await click("Improve with AI");

    const alert = screen.getByRole("alert");
    expect(alert.textContent).toContain("The letter is unchanged");
    expect(alert.classList.contains("shake")).toBe(true);
  });
});

describe("waiting for the AI", () => {
  it("shimmers until the answer comes", async () => {
    let answer: (value: string) => void = () => {};
    await openLetter(
      () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
    );

    await click("Improve with AI");
    expect(screen.getByText(/up to 40 seconds/).classList.contains("shimmer")).toBe(true);

    await act(async () => {
      answer("One more paragraph.");
    });
    expect(screen.queryByText(/up to 40 seconds/)).toBeNull();
    expect(document.querySelector(".shimmer")).toBeNull();
  });
});
