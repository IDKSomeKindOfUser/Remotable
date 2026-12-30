// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { VerdictDrawer } from "@/app/_components/verdict-drawer";
import type { FeedItem } from "@/jobs/feed";

afterEach(cleanup);

const item: FeedItem = {
  job: {
    source: "telegram",
    externalId: "jobs/1",
    url: "https://t.me/jobs/1",
    title: "C++ & QA",
    company: "Acme",
    location: { kind: "worldwide" },
    seniority: [],
    salary: null,
    publishedAt: new Date("2026-12-01"),
    expiresAt: new Date("2026-12-08"),
    skills: [],
  },
  result: {
    verdict: "maybe",
    countryBlocked: false,
    matched: ["React"],
    missingRequired: [],
    missingOptional: [],
  },
};

async function openLetter(loadDescription: () => Promise<string | null>, lang: "ru" | "en" = "en") {
  render(
    <VerdictDrawer
      item={item}
      country="KG"
      lang={lang}
      onClose={() => {}}
      loadDescription={loadDescription}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: lang === "ru" ? "Письмо" : "Cover letter" }));
  return screen.findByRole<HTMLTextAreaElement>("textbox", {
    name: lang === "ru" ? "Текст письма" : "Letter text",
  });
}

test("Написать opens a draft with the subject only and copies the current editable letter", async () => {
  const write = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined);
  const load = vi.fn(async () => "Контакт: qa+jobs@example.org, @Team_HR");
  const letter = await openLetter(load, "ru");
  expect(load).toHaveBeenCalledTimes(1);
  expect(letter.value.length).toBeGreaterThan(0);
  const mail = () =>
    new URL(
      screen.getByRole<HTMLAnchorElement>("link", { name: /Написать.*qa\+jobs@example\.org/ }).href,
    );
  expect(mail().protocol).toBe("mailto:");
  expect(decodeURIComponent(mail().pathname)).toBe("qa+jobs@example.org");
  expect(mail().searchParams.get("subject")).toBe("Application for C++ & QA");
  expect(mail().searchParams.get("body")).toBe("");
  const edit = "Привет!\nC++ & C#? 100% + #2";
  fireEvent.change(letter, { target: { value: edit } });
  fireEvent.click(screen.getByRole("link", { name: /Написать.*qa\+jobs@example\.org/ }));
  expect(write).toHaveBeenLastCalledWith(edit);
  expect(mail().searchParams.get("body")).toBe("");
  expect(screen.getByRole("link", { name: /@Team_HR/ }).getAttribute("href")).toBe(
    "https://t.me/Team_HR",
  );
  expect(screen.getByRole("button", { name: "Скопировать письмо" })).toBeTruthy();
});

test("a form opens without appending the letter", async () => {
  await openLetter(async () => "Apply: https://example.org/apply?id=3");
  expect(screen.getByRole("link", { name: "Apply" }).getAttribute("href")).toBe(
    "https://example.org/apply?id=3",
  );
});

test.each([
  async () => null,
  async () => "Subscribe: @jobsfeed",
  async () => {
    throw new Error("offline");
  },
])("letter remains usable without contacts %#", async (load) => {
  const letter = await openLetter(load);
  expect(letter.value).toContain("Hello");
  expect(letter.closest("section")?.querySelectorAll("a")).toHaveLength(0);
});
