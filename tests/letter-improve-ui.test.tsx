// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { VerdictDrawer } from "@/app/_components/verdict-drawer";
import type { FeedItem } from "@/jobs/feed";
import { writeDetails } from "@/letters/details";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

afterEach(() => {
  cleanup();
  localStorage.clear();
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
  },
  result: {
    verdict: "maybe",
    countryBlocked: false,
    matched: ["React"],
    missingRequired: ["Docker"],
    missingOptional: [],
  },
} as unknown as FeedItem;

const paragraph = "I would use React to build your dashboards.";
type Improve = NonNullable<Parameters<typeof VerdictDrawer>[0]["improve"]>;

const drawer = (improve?: Improve, lang: "en" | "ru" = "en") => (
  <VerdictDrawer
    item={item}
    country="KG"
    lang={lang}
    onClose={() => {}}
    loadDescription={async () => null}
    improve={improve}
  />
);

const letter = () => screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Letter text" });
const improveButton = () =>
  screen.getByRole<HTMLButtonElement>("button", { name: "Improve with AI" });

async function writeLetter() {
  fireEvent.click(screen.getByRole("button", { name: "Cover letter" }));
  await waitFor(() => expect(letter().value).toContain("Hello"));
  return letter().value;
}

describe("Improve with AI", () => {
  it("appears only once there is a letter, with a warning about the external service", async () => {
    render(drawer(async () => paragraph));
    expect(screen.queryByRole("button", { name: "Improve with AI" })).toBeNull();

    await writeLetter();

    expect(improveButton()).toBeTruthy();
    expect(screen.getByText(/external AI service \(Kilo\)/)).toBeTruthy();
  });

  it("is absent when the page gives no way to ask", async () => {
    render(drawer());
    await writeLetter();

    expect(screen.queryByRole("button", { name: "Improve with AI" })).toBeNull();
  });

  it("adds the paragraph after the first one and keeps the user's edits", async () => {
    writeDetails({ name: "Alice Smith", about: "I build web apps.", github: "", portfolio: "" });
    let answer: (value: string) => void = () => {};
    const improve = vi.fn<Improve>(
      () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
    );
    render(drawer(improve));
    const before = await writeLetter();

    fireEvent.click(improveButton());

    expect(improve).toHaveBeenCalledWith({
      source: "himalayas",
      externalId: "1",
      skills: ["React"],
      about: "I build web apps.",
      country: "KG",
    });
    expect(improveButton().disabled).toBe(true);
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Cover letter" }).disabled).toBe(
      true,
    );
    expect(screen.getByText(/up to 40 seconds/)).toBeTruthy();

    fireEvent.change(letter(), { target: { value: `${before}\n\nMy own line.` } });
    answer(paragraph);

    await waitFor(() => expect(letter().value).toContain(paragraph));
    const parts = before.split("\n\n");
    expect(letter().value).toBe(
      [...parts.slice(0, 2), paragraph, ...parts.slice(2), "My own line."].join("\n\n"),
    );
    // A second paragraph would repeat the first.
    expect(improveButton().disabled).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Cover letter" }));
    await waitFor(() => expect(letter().value).toBe(before));
    expect(improveButton().disabled).toBe(false);
  });

  it.each([
    ["no answer", async () => null],
    [
      "an error",
      async () => {
        throw new Error("offline");
      },
    ],
  ])("keeps the letter on %s and allows another try", async (_name, improve: Improve) => {
    render(drawer(improve));
    const before = await writeLetter();

    fireEvent.click(improveButton());

    await waitFor(() => expect(screen.getByText(/The letter is unchanged/)).toBeTruthy());
    expect(letter().value).toBe(before);
    expect(improveButton().disabled).toBe(false);
  });

  it("is labelled in Russian", async () => {
    render(drawer(async () => paragraph, "ru"));
    fireEvent.click(screen.getByRole("button", { name: "Письмо" }));

    await waitFor(() => expect(screen.getByRole("button", { name: "Улучшить с ИИ" })).toBeTruthy());
  });
});
