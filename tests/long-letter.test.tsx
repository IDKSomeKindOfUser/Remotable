// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { JobCard } from "@/app/_components/job-card";
import { sendHref } from "@/app/_components/send-letter";
import { showToast } from "@/app/_components/toast";
import { VerdictDrawer } from "@/app/_components/verdict-drawer";
import type { FeedItem } from "@/jobs/feed";
import { packSend } from "@/letters/pack";
import { mailLink } from "@/letters/send";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/app/_components/toast", async (original) => ({
  ...(await original<typeof import("@/app/_components/toast")>()),
  showToast: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

const email = "jobs@example.org";
const send = { email, telegram: null };
const long = "Разрабатываю интерфейсы и пишу тесты. ".repeat(40);
const longToast = "Письмо длинное и в ссылку не влезло. Оно скопировано, вставьте его в письмо.";
const [item] = packSend([
  {
    job: {
      source: "himalayas",
      externalId: "1",
      title: "QA Engineer",
      company: "Acme",
      url: "https://example.org/1",
      location: { kind: "worldwide" },
      seniority: [],
      salary: null,
      publishedAt: new Date("2026-12-01"),
      expiresAt: new Date("2027-01-29"),
      skills: [],
    },
    result: {
      verdict: "maybe",
      countryBlocked: false,
      matched: ["React"],
      missingRequired: [],
      missingOptional: [],
    },
    send,
  } satisfies FeedItem,
]) as [FeedItem];

test("a link of exactly 4000 characters keeps the body, a longer one leaves it out", () => {
  const room = 4000 - mailLink(email, "Hi", "").length;
  const fits = "a".repeat(room);
  expect(sendHref(send, "email", "Hi", fits)).toBe(mailLink(email, "Hi", fits));
  expect(sendHref(send, "email", "Hi", `${fits}a`)).toBe(mailLink(email, "Hi", ""));
});

test("card: a long letter goes to the clipboard, the link keeps only the subject", async () => {
  const write = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined);
  render(
    <JobCard
      item={item}
      lang="ru"
      country="KG"
      onOpen={vi.fn()}
      profile={{ name: "Анна", about: long, github: "", portfolio: "" }}
    />,
  );
  const link = screen.getByRole("link", { name: "Написать на почту" });
  fireEvent.click(link);
  expect(link.getAttribute("href")).toMatch(/^mailto:jobs@example\.org\?subject=[^&]+&body=$/);
  expect(write.mock.calls[0]?.[0]).toContain(long.trim());
  await waitFor(() => expect(vi.mocked(showToast).mock.calls[0]?.[0]).toBe(longToast));
});

test("drawer: the link under an edited long letter keeps only the subject", async () => {
  const write = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined);
  render(
    <VerdictDrawer
      item={item}
      country="KG"
      lang="ru"
      onClose={() => {}}
      loadDescription={async () => `Пишите на ${email}`}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Письмо" }));
  const area = await screen.findByRole("textbox");
  fireEvent.change(area, { target: { value: long } });
  const link = screen.getByRole("link", { name: /jobs@example\.org/ });
  expect(link.getAttribute("href")).toMatch(/^mailto:jobs@example\.org\?subject=[^&]+&body=$/);
  fireEvent.click(link);
  expect(write).toHaveBeenCalledWith(long);
  expect(await screen.findByText(longToast)).toBeTruthy();
});
