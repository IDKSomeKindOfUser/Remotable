// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, test, vi } from "vitest";
import { JobCard } from "@/app/_components/job-card";
import { showToast } from "@/app/_components/toast";
import type { Lang } from "@/i18n/messages";
import type { FeedItem, SendContacts } from "@/jobs/feed";
import { composeLetter } from "@/letters/compose";
import { clearDetails, writeDetails } from "@/letters/details";
import { packSend } from "@/letters/pack";
import { mailLink } from "@/letters/send";
import type { Mark } from "@/marks/marks";

vi.mock("@/app/_components/toast", () => ({ showToast: vi.fn() }));

afterEach(() => {
  cleanup();
  clearDetails();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

const item: FeedItem = {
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
    missingRequired: ["Docker"],
    missingOptional: [],
  },
};
const email = "qa+jobs@example.org";
const telegram = "@Acme_Hiring";
const spam = "Please mention the word Sky and tag QA42 when applying.";
const both = { email, telegram, spam };
const chat = { email: null, telegram, spam };
const profile = { name: "Anna", about: "I test apps.", github: "", portfolio: "" };
const applied: Mark = {
  kind: "applied",
  keys: ["himalayas:1"],
  title: item.job.title,
  company: item.job.company,
  url: item.job.url,
  at: Date.parse("2026-12-28"),
};

const copy = {
  en: {
    email: "Write an email",
    chat: "Write in Telegram",
    mailToast: "Letter copied. If your mail app shows an empty letter, paste it.",
    chatToast: "Letter copied. Paste it into the chat.",
    error: "Could not copy the letter. Open the vacancy and copy it there.",
    resume: "Attach your resume before sending.",
    question: "Already sent it?",
    yes: "Yes, I applied",
    applied: "Applied",
    no: "Not now",
  },
  ru: {
    email: "Написать на почту",
    chat: "Написать в Telegram",
    mailToast: "Письмо скопировано. Если в почте пусто, вставьте его.",
    chatToast: "Письмо скопировано, вставьте его в чат.",
    error: "Не удалось скопировать письмо. Откройте вакансию и скопируйте его там.",
    resume: "Прикрепите резюме перед отправкой.",
    question: "Уже отправили письмо?",
    yes: "Да, откликнулся",
    applied: "Откликнулся",
    no: "Не сейчас",
  },
};

function card(lang: Lang, send: SendContacts, mark?: Mark) {
  const [packed] = packSend([{ ...item, send }]);
  if (!packed) throw new Error("Missing packed card");
  return { item: packed, lang, country: "KG", onOpen: vi.fn(), onMark: vi.fn(), mark };
}

function expectedLetter() {
  return composeLetter({
    job: item.job,
    result: item.result,
    country: "KG",
    profile,
    description: spam,
  });
}

test.each([undefined, "%%%broken%%%"])("no send link for contact %s", (contact) => {
  render(<JobCard item={{ ...item, contact }} lang="en" country="KG" onOpen={vi.fn()} />);
  expect(screen.queryByRole("link", { name: /Write an email|Write in Telegram/ })).toBeNull();
});

test.each([both, chat])("server markup hides the contact for %o", (send) => {
  const html = renderToStaticMarkup(<JobCard {...card("en", send)} />);
  expect(html).toContain(send.email ? copy.en.email : copy.en.chat);
  expect(html).not.toContain(email);
  expect(html).not.toContain("Acme_Hiring");
});

test.each([
  "en",
  "ru",
] as const)("%s email takes priority and offers to mark it until dismissed", async (lang) => {
  const t = copy[lang];
  const write = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined);
  const props = card(lang, both);
  writeDetails({ ...profile, about: "Old details" });
  render(<JobCard {...props} profile={profile} />);
  const link = screen.getByRole("link", { name: t.email });
  expect(link.classList.contains("btn-primary")).toBe(true);
  expect(screen.queryByRole("link", { name: t.chat })).toBeNull();
  expect(screen.queryByText(t.resume)).toBeNull();
  expect(screen.queryByText(t.question)).toBeNull();
  expect(screen.queryByRole("button", { name: t.yes })).toBeNull();
  expect(screen.queryByRole("button", { name: t.no })).toBeNull();
  expect(write).not.toHaveBeenCalled();
  expect(showToast).not.toHaveBeenCalled();

  fireEvent.click(link);
  const { subject, body } = expectedLetter();
  expect(link.getAttribute("href")).toBe(mailLink(email, subject, body));
  expect(write).toHaveBeenCalledWith(body);
  await waitFor(() => expect(vi.mocked(showToast).mock.calls[0]?.[0]).toBe(t.mailToast));
  expect(props.onOpen).not.toHaveBeenCalled();
  expect(props.onMark).not.toHaveBeenCalled();
  expect(screen.getByText(t.resume)).toBeTruthy();
  expect(screen.getByText(t.question)).toBeTruthy();
  expect(screen.getByRole("button", { name: t.yes })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: t.no }));
  expect(screen.queryByText(t.resume)).toBeNull();
  expect(screen.queryByText(t.question)).toBeNull();
  expect(props.onMark).not.toHaveBeenCalled();

  fireEvent.click(link);
  fireEvent.click(screen.getByRole("button", { name: t.yes }));
  expect(props.onMark).toHaveBeenCalledWith(props.item, "applied");
  expect(screen.queryByText(t.resume)).toBeNull();
});

test.each([
  "en",
  "ru",
] as const)("%s Telegram uses the guest profile saved after render", async (lang) => {
  const t = copy[lang];
  const write = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined);
  render(<JobCard {...card(lang, chat)} onMark={undefined} />);
  const link = screen.getByRole<HTMLAnchorElement>("link", { name: t.chat });
  expect(screen.queryByRole("link", { name: t.email })).toBeNull();
  writeDetails(profile);
  fireEvent.click(link);
  expect(link.getAttribute("href")).toBe("https://t.me/Acme_Hiring");
  expect(link.getAttribute("target")).toBe("_blank");
  expect(link.relList.contains("noopener")).toBe(true);
  expect(write).toHaveBeenCalledWith(expectedLetter().body);
  await waitFor(() => expect(vi.mocked(showToast).mock.calls[0]?.[0]).toBe(t.chatToast));
  expect(screen.getByText(t.resume)).toBeTruthy();
  expect(screen.queryByText(t.question)).toBeNull();
  expect(screen.queryByRole("button", { name: t.yes })).toBeNull();
  expect(screen.getByRole("button", { name: t.no })).toBeTruthy();
});

test("an applied card has a secondary link and only the resume reminder", async () => {
  vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined);
  render(<JobCard {...card("en", { email, telegram: null }, applied)} />);
  const link = screen.getByRole("link", { name: copy.en.email });
  expect(link.classList.contains("btn-secondary")).toBe(true);
  expect(link.classList.contains("btn-primary")).toBe(false);
  writeDetails(profile);
  fireEvent.click(link);
  const { subject, body } = composeLetter({
    job: item.job,
    result: item.result,
    country: "KG",
    profile,
  });
  expect(link.getAttribute("href")).toBe(mailLink(email, subject, body));
  await waitFor(() => expect(vi.mocked(showToast).mock.calls[0]?.[0]).toBe(copy.en.mailToast));
  expect(screen.getByText(copy.en.resume)).toBeTruthy();
  expect(screen.queryByText(copy.en.question)).toBeNull();
  expect(screen.queryByRole("button", { name: copy.en.yes })).toBeNull();
  expect(screen.getByRole("button", { name: copy.en.no })).toBeTruthy();
});

test.each(["en", "ru"] as const)("%s rejected clipboard still opens email", async (lang) => {
  vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(new Error("blocked"));
  render(<JobCard {...card(lang, both)} profile={profile} />);
  const link = screen.getByRole("link", { name: copy[lang].email });
  fireEvent.click(link);
  const { subject, body } = expectedLetter();
  expect(link.getAttribute("href")).toBe(mailLink(email, subject, body));
  await waitFor(() => expect(showToast).toHaveBeenCalledWith(copy[lang].error, { error: true }));
  expect(screen.getByText(copy[lang].resume)).toBeTruthy();
});

test.each(["en", "ru"] as const)("%s missing clipboard still opens Telegram", async (lang) => {
  vi.stubGlobal("navigator", { clipboard: undefined });
  render(<JobCard {...card(lang, chat)} />);
  const link = screen.getByRole("link", { name: copy[lang].chat });
  fireEvent.click(link);
  expect(link.getAttribute("href")).toBe("https://t.me/Acme_Hiring");
  await waitFor(() => expect(showToast).toHaveBeenCalledWith(copy[lang].error, { error: true }));
  expect(screen.getByText(copy[lang].resume)).toBeTruthy();
});
