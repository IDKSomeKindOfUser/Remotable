// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { VerdictDrawer } from "@/app/_components/verdict-drawer";
import { type Lang, messages } from "@/i18n/messages";
import type { FeedItem, SendContacts } from "@/jobs/feed";
import { composeLetter } from "@/letters/compose";
import { packSend } from "@/letters/pack";
import { mailLink } from "@/letters/send";
import type { Mark } from "@/marks/marks";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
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
    missingRequired: [],
    missingOptional: [],
  },
};
const email = "qa+jobs@example.org";
const telegram = "@Acme_Hiring";
const spam = "Please mention the word Sky and tag QA42 when applying.";
const both = { email, telegram, spam };
const chat = { email: null, telegram, spam };
const details = { name: "Anna", about: "I test apps.", github: "", portfolio: "" };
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
    mailHint: "The email opens with the subject only. The letter is copied: paste it in.",
    chatHint: "The letter will be copied. Paste it into the chat.",
    mailToast: "Letter copied. Paste it into the email.",
    chatToast: "Letter copied. Paste it into the chat.",
    error: "Could not copy the letter. Open the vacancy and copy it there.",
    resume: "Attach your resume before sending.",
    mark: "Yes, I applied",
    question: "Already sent it?",
    no: "Not now",
  },
  ru: {
    email: "Написать на почту",
    chat: "Написать в Telegram",
    mailHint: "В почте будет только тема. Текст письма скопируется, вставьте его сами.",
    chatHint: "Письмо скопируется, вставьте его в чат.",
    mailToast: "Письмо скопировано, вставьте его в письмо.",
    chatToast: "Письмо скопировано, вставьте его в чат.",
    error: "Не удалось скопировать письмо. Откройте вакансию и скопируйте его там.",
    resume: "Прикрепите резюме перед отправкой.",
    mark: "Да, откликнулся",
    question: "Уже отправили письмо?",
    no: "Не сейчас",
  },
};

function drawer(lang: Lang, send?: SendContacts, mark?: Mark, withMarks = true) {
  const [packed] = send ? packSend([{ ...item, send }]) : [item];
  if (!packed) throw new Error("Missing packed card");
  const onMark = vi.fn();
  const loadDescription = vi.fn(async () => `Contact: ${email}. ${spam}`);
  const improve = vi.fn(async () => "AI paragraph");
  render(
    <VerdictDrawer
      item={packed}
      lang={lang}
      country="KG"
      details={details}
      onClose={vi.fn()}
      onMark={withMarks ? onMark : undefined}
      mark={mark}
      loadDescription={loadDescription}
      improve={improve}
    />,
  );
  const dialog = screen.getByRole("dialog");
  const actions = dialog.querySelector<HTMLElement>(".drawer-actions");
  if (!actions) throw new Error("Missing drawer actions");
  return { packed, onMark, loadDescription, dialog: within(dialog), actions: within(actions) };
}

function openLetter(lang: Lang) {
  const t = messages(lang).drawer;
  fireEvent.click(screen.getByRole("button", { name: t.coverLetter }));
  return screen.findByRole<HTMLTextAreaElement>("textbox", { name: t.letterText });
}

test("without contact the source remains primary and the existing letter opens normally", async () => {
  const { actions, dialog } = drawer("en");
  expect(actions.queryByRole("link", { name: /Write an email|Write in Telegram/ })).toBeNull();
  expect(actions.getByRole("link").matches(".source-link.btn-primary")).toBe(true);
  expect(dialog.queryByText(copy.en.resume)).toBeNull();
  expect((await openLetter("en")).value).toContain("Hello Acme team,");
  expect(dialog.getByRole("button", { name: "Improve with AI" })).toBeTruthy();
});

test.each([
  "en",
  "ru",
] as const)("%s drawer sends before opening the letter and offers to mark it", async (lang) => {
  const t = copy[lang];
  const write = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined);
  const { packed, onMark, loadDescription, dialog, actions } = drawer(lang, both);
  const link = actions.getByRole("link", { name: t.email });
  expect(actions.queryByRole("link", { name: t.chat })).toBeNull();
  const source = actions.getByRole("link", { name: messages(lang).drawer.openOn("Himalayas") });
  expect(source.matches(".source-link.btn-secondary")).toBe(true);
  expect(source.getAttribute("href")).toBe(item.job.url);
  expect(dialog.getByText(email)).toBeTruthy();
  expect(dialog.getByText(t.mailHint)).toBeTruthy();
  expect(dialog.queryByText(t.resume)).toBeNull();
  expect(dialog.queryByRole("button", { name: t.mark })).toBeNull();
  fireEvent.click(link);
  const { subject, body } = composeLetter({
    job: item.job,
    result: item.result,
    country: "KG",
    profile: details,
    description: spam,
  });
  expect(link.getAttribute("href")).toBe(mailLink(email, subject, ""));
  expect(write).toHaveBeenCalledWith(body);
  expect(loadDescription).not.toHaveBeenCalled();
  expect(dialog.queryByRole("textbox")).toBeNull();
  expect(await dialog.findByText(t.mailToast)).toBeTruthy();
  expect(dialog.getByText(t.resume)).toBeTruthy();
  expect(onMark).not.toHaveBeenCalled();
  expect(dialog.getByText(t.question)).toBeTruthy();
  fireEvent.click(dialog.getByRole("button", { name: t.no }));
  expect(dialog.queryByText(t.resume)).toBeNull();
  expect(onMark).not.toHaveBeenCalled();
  fireEvent.click(link);
  fireEvent.click(dialog.getByRole("button", { name: t.mark }));
  expect(onMark).toHaveBeenCalledWith(packed, "applied");
  expect(dialog.queryByText(t.resume)).toBeNull();
});

test.each([
  "en",
  "ru",
] as const)("%s Telegram sends the edited letter without a mark action", async (lang) => {
  const t = copy[lang];
  const write = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined);
  const { dialog, actions } = drawer(lang, chat, undefined, false);
  const link = actions.getByRole<HTMLAnchorElement>("link", { name: t.chat });
  expect(dialog.getByText(telegram)).toBeTruthy();
  expect(dialog.getByText(t.chatHint)).toBeTruthy();
  const letter = await openLetter(lang);
  const edit = "Привет!\nC++ & QA #2";
  fireEvent.change(letter, { target: { value: edit } });
  fireEvent.click(link);
  expect(link.getAttribute("href")).toBe("https://t.me/Acme_Hiring");
  expect(link.getAttribute("target")).toBe("_blank");
  expect(link.relList.contains("noopener")).toBe(true);
  expect(write).toHaveBeenCalledWith(edit);
  expect(await dialog.findByText(t.chatToast)).toBeTruthy();
  expect(dialog.getByText(t.resume)).toBeTruthy();
  expect(dialog.queryByRole("button", { name: t.mark })).toBeNull();
});

test("an applied vacancy sends the edited text to the clipboard, not into the mail body", async () => {
  const write = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined);
  const { dialog, actions } = drawer("en", both, applied);
  const letter = await openLetter("en");
  const edit = "My own text\nC++ & QA #2";
  fireEvent.change(letter, { target: { value: edit } });
  const link = actions.getByRole("link", { name: copy.en.email });
  fireEvent.click(link);
  expect(link.getAttribute("href")).toBe(mailLink(email, "Application for QA Engineer", ""));
  expect(write).toHaveBeenCalledWith(edit);
  expect(await dialog.findByText(copy.en.mailToast)).toBeTruthy();
  expect(dialog.getByText(copy.en.resume)).toBeTruthy();
  expect(dialog.queryByRole("button", { name: copy.en.mark })).toBeNull();
});

test.each([
  "en",
  "ru",
] as const)("%s clipboard failure shows an error inside the drawer and keeps the link", async (lang) => {
  const t = copy[lang];
  const missing = lang === "ru";
  if (missing) vi.stubGlobal("navigator", { clipboard: undefined });
  else vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(new Error("blocked"));
  const { dialog, actions } = drawer(lang, missing ? chat : both);
  const link = actions.getByRole("link", { name: missing ? t.chat : t.email });
  fireEvent.click(link);
  const { subject } = composeLetter({
    job: item.job,
    result: item.result,
    country: "KG",
    profile: details,
    description: spam,
  });
  expect(link.getAttribute("href")).toBe(
    missing ? "https://t.me/Acme_Hiring" : mailLink(email, subject, ""),
  );
  expect((await dialog.findByRole("alert")).textContent).toContain(t.error);
  expect(dialog.getByText(t.resume)).toBeTruthy();
});

test.each([
  "en",
  "ru",
] as const)("%s UI opens a Russian vacancy in Russian and hides AI controls", async (lang) => {
  const job = { ...item.job, language: "ru" as const };
  const description = `Contact: ${email}. ${spam}`;
  render(
    <VerdictDrawer
      item={{ ...item, job }}
      country="KG"
      lang={lang}
      details={details}
      onClose={vi.fn()}
      loadDescription={async () => description}
      improve={vi.fn(async () => "AI paragraph")}
    />,
  );
  const letter = await openLetter(lang);
  expect(letter.value).toMatch(/^Здравствуйте!/);
  const link = screen.getByRole<HTMLAnchorElement>("link", { name: /qa\+jobs@example\.org/ });
  expect(new URL(link.href).searchParams.get("subject")).toBe("Отклик на вакансию «QA Engineer»");
  const t = messages(lang).drawer;
  expect(screen.queryByRole("button", { name: t.improve })).toBeNull();
  expect(screen.queryByText(t.improveWarning)).toBeNull();
  const expected = composeLetter({
    job,
    result: item.result,
    country: "KG",
    profile: details,
    description,
  });
  expect(letter.value).toBe(expected.body);
});
